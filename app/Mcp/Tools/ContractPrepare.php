<?php

namespace App\Mcp\Tools;

use App\Http\Controllers\Concerns\ReadsUnitOccupancy;
use App\Models\AssistantDraft;
use App\Models\Client;
use App\Models\Company;
use App\Models\Contract;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\JsonSchema\Types\Type;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Mcp\Request;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Throwable;

#[Name('contract_prepare')]
#[Description('Fill in a new contract with a client who rents rooms, shops or apartments, for the user to check and save. Nothing is saved. Find empty units with free_units first. Prepare again with everything to change something. It cannot renew, change or end a contract.')]
class ContractPrepare extends CompanyTool
{
    use ReadsUnitOccupancy;

    /**
     * The most units one prepared contract rents.
     */
    private const MAX_UNITS = 200;

    protected array $permissions = ['contracts.create'];

    /**
     * @return array<string, Type>
     */
    public function schema(JsonSchema $schema): array
    {
        return [
            'client_name' => $schema->string()->required()->description('The client who rents.'),
            'is_new_client' => $schema->boolean()->description('True only when the user says the client is new.'),
            'client_kind' => $schema->string()->enum(Client::TYPES)->description('For a new client: a company or a person.'),
            'client_phone' => $schema->string()->description('For a new client, when the user gave it.'),
            'start_date' => $schema->string()->required()->description('The first day, as YYYY-MM-DD.'),
            'end_date' => $schema->string()->required()->description('The last day, as YYYY-MM-DD. One year from 2027-01-01 ends on 2027-12-31.'),
            'units' => $schema->array()->items($schema->object([
                'property' => $schema->string()->required()->description('The name or code of the property.'),
                'kind' => $schema->string()->enum(self::OCCUPANCY_KINDS)->required(),
                'number' => $schema->string()->required(),
            ]))->required()->description('The units rented, each one empty now.'),
            'monthly_rent' => $schema->number()->description('The rent a month for all the units together. Left out, the form uses the units\' own rents.'),
            'payments_per_year' => $schema->integer()->description('How many payments a year, 1 to 12. 12 when left out.'),
            'people_count' => $schema->integer()->description('How many people will live there, when the user said so.'),
            'security_deposit' => $schema->number()->description('Only when the user gave it.'),
            'notes' => $schema->string(),
        ];
    }

    protected function answer(Company $company, User $user, Request $request): array
    {
        $start = $this->day($request->get('start_date'), 'start_date');
        $end = $this->day($request->get('end_date'), 'end_date');

        if ($end->lte($start)) {
            throw ValidationException::withMessages(['end_date' => 'The contract must end after it starts.']);
        }

        $client = $this->client($company, $request);
        $units = $this->units($company, $request);
        $payments = $request->integer('payments_per_year', 12);
        $payments = in_array($payments, Contract::PAYMENTS_PER_YEAR, true) ? $payments : 12;
        $amount = fn (string $field): ?float => is_numeric($request->get($field)) && $request->get($field) > 0 ? round((float) $request->get($field), 2) : null;
        $rent = $amount('monthly_rent');
        $deposit = $amount('security_deposit');
        $people = max(0, $request->integer('people_count')) ?: null;
        $days = "{$start->format('j M Y')} – {$end->format('j M Y')}";
        $money = fn (float $value): string => $company->default_currency.' '.number_format($value, fmod($value, 1.0) === 0.0 ? 0 : 2);
        $unitNames = $units->groupBy('property')->map(fn (Collection $at, string $property) => "{$property}: ".$at->map(fn (array $unit) => Str::ucfirst($unit['kind'])." {$unit['number']}")->join(', '))->join('; ');

        $draft = AssistantDraft::prepare($user, 'contract', [
            ...$client['form'],
            'start_date' => $start->toDateString(),
            'end_date' => $end->toDateString(),
            'payments_per_year' => $payments,
            'monthly_rent' => $rent,
            'people_count' => $people,
            'security_deposit' => $deposit,
            'notes' => Str::limit(trim((string) $request->string('notes')), 2000, ''),
            'lines' => $units->map(fn (array $unit) => [
                'id' => null,
                'unit_type' => $unit['kind'],
                'property_id' => $unit['propertyId'],
                'room_id' => $unit['kind'] === 'room' ? $unit['id'] : null,
                'apartment_id' => $unit['kind'] === 'apartment' ? $unit['id'] : null,
                'shop_id' => $unit['kind'] === 'shop' ? $unit['id'] : null,
                'start_date' => '',
                'end_date' => '',
            ])->values()->all(),
        ], [
            'title' => $client['name'],
            'for' => $days,
            'fields' => array_values(array_filter([
                ['key' => 'units', 'value' => Str::limit($unitNames, 300)],
                ['key' => 'payments', 'value' => (string) $payments],
                $rent === null ? null : ['key' => 'rent', 'value' => $money($rent)],
                $people === null ? null : ['key' => 'people', 'value' => (string) $people],
                $deposit === null ? null : ['key' => 'deposit', 'value' => $money($deposit)],
            ])),
            'missing' => [],
        ]);

        return [
            'draft_id' => $draft->id,
            'saved' => false,
            'next' => 'The user opens it from the card, checks it, adds any deposit or commission receipt and saves it.',
            'client' => $client['name'],
            'isNewClient' => $client['form']['client_mode'] === 'new',
            'units' => $units->count(),
            'monthlyRent' => $rent ?? 'the units\' own rents, filled in on the form',
        ];
    }

    /**
     * @throws ValidationException
     */
    private function day(mixed $date, string $field): CarbonImmutable
    {
        try {
            $day = is_string($date) ? CarbonImmutable::createFromFormat('!Y-m-d', $date) : null;
        } catch (Throwable) {
            $day = null;
        }

        return $day ?: throw ValidationException::withMessages([$field => "Give {$field} as YYYY-MM-DD."]);
    }

    /**
     * The client on file called what was asked for, or a new one when the user said so.
     *
     * @return array{name: string, form: array<string, mixed>}
     *
     * @throws ValidationException When none or several are called that.
     */
    private function client(Company $company, Request $request): array
    {
        $name = Str::limit(trim((string) $request->string('client_name')), 255, '');

        if ($name === '') {
            throw ValidationException::withMessages(['client_name' => 'Ask who the contract is with.']);
        }

        $clients = $company->clients()->where('status', 'active')->orderBy('name')->get(['id', 'name', 'client_type']);
        $named = $clients->filter(fn (Client $client) => Str::lower(trim($client->name)) === Str::lower($name));
        $matches = $named->isNotEmpty() ? $named : $clients->filter(fn (Client $client) => Str::contains($client->name, $name, ignoreCase: true));

        if ($request->boolean('is_new_client') && $named->isEmpty()) {
            $kind = $request->get('client_kind') === 'individual' ? 'individual' : 'company';

            return ['name' => $name, 'form' => ['client_mode' => 'new', 'client_type' => $kind, 'client_id' => null, 'new_client' => ['name' => $name, 'phone' => Str::limit(trim((string) $request->string('client_phone')), 40, '')]]];
        }

        if ($matches->count() === 1) {
            $client = $matches->first();

            return ['name' => $client->name, 'form' => ['client_mode' => 'existing', 'client_type' => $client->client_type, 'client_id' => $client->id]];
        }

        throw ValidationException::withMessages(['client_name' => $matches->isEmpty()
            ? "No client on file is called \"{$name}\". Ask whether it is a new client, and if so their phone and whether they are a company or a person."
            : "Several clients match \"{$name}\": {$matches->take(10)->pluck('name')->join(', ')}. Ask which one."]);
    }

    /**
     * The units asked for, each empty now.
     *
     * @return Collection<int, array{id: int, kind: string, number: string, property: string, propertyId: int}>
     *
     * @throws ValidationException When one is not there or is let.
     */
    private function units(Company $company, Request $request): Collection
    {
        $asked = collect($request->get('units') ?? [])->filter(fn (mixed $unit) => is_array($unit))->take(self::MAX_UNITS);

        if ($asked->isEmpty()) {
            throw ValidationException::withMessages(['units' => 'Ask which rooms, shops or apartments are rented.']);
        }

        $today = CarbonImmutable::today();

        return $asked->groupBy(fn (array $unit) => Str::lower(trim((string) ($unit['property'] ?? ''))))->flatMap(function (Collection $wanted) use ($company, $today): Collection {
            $property = $this->property($company, $wanted->first()['property'] ?? '')
                ?? throw ValidationException::withMessages(['units' => 'Name the property of each unit.']);
            $units = $this->unitsOver($company, ['on' => $today, 'from' => $today, 'to' => $today], $property->id);

            return $wanted->map(function (array $asked) use ($units, $property): array {
                $kind = $asked['kind'] ?? 'room';
                $number = trim((string) ($asked['number'] ?? ''));
                $unit = $units->first(fn (array $unit) => $unit['kind'] === $kind && Str::lower($unit['number']) === Str::lower($number));

                if ($unit === null) {
                    throw ValidationException::withMessages(['units' => "There is no {$kind} {$number} at {$property->name}."]);
                }

                if ($unit['state'] !== 'vacant') {
                    throw ValidationException::withMessages(['units' => Str::ucfirst($unit['kind'])." {$unit['number']} at {$property->name} is not free. Use free_units to see which are."]);
                }

                return [...collect($unit)->only(['id', 'kind', 'number'])->all(), 'property' => $property->name, 'propertyId' => $property->id];
            });
        })->unique(fn (array $unit) => "{$unit['kind']}:{$unit['id']}")->values();
    }
}
