<?php

namespace App\Http\Requests;

use App\Models\Apartment;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\Property;
use App\Models\Room;
use App\Models\RoomRental;
use App\Models\Shop;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Changing a contract's client or a short-term renter to another unit of
 * the same kind in a property, from the room allocation page: by dragging
 * a row onto another, or by typing the other unit's number.
 *
 * A move needs the other unit in service and empty for as long as the
 * holder keeps it. A swap trades units with whoever holds the other one
 * (one contract or rental), so each takes the other's unit; neither may
 * clash with anyone else booked there. A swap onto an empty unit is a move.
 */
class UnitMoveRequest extends CompanyScopedRequest
{
    public const KINDS = ['rooms', 'shops', 'apartments'];

    public const HOLDERS = ['contract', 'rental'];

    public const MODES = ['move', 'swap'];

    /**
     * Unit statuses that take a unit out of service.
     */
    private const OUT_OF_SERVICE = ['inactive', 'under_maintenance'];

    protected ?string $recordParameter = 'property';

    private Room|Shop|Apartment|null $unit = null;

    private Room|Shop|Apartment|null $target = null;

    private Contract|RoomRental|null $holder = null;

    private Contract|RoomRental|null $otherHolder = null;

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'kind' => ['required', Rule::in(self::KINDS)],
            'unit_id' => ['required', 'integer'],
            'holder' => ['required', Rule::in(self::HOLDERS)],
            'holder_id' => ['required', 'integer'],
            'target' => ['required', 'string', 'max:50'],
            'mode' => ['sometimes', Rule::in(self::MODES)],
        ];
    }

    /**
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                if ($validator->errors()->isNotEmpty()) {
                    return;
                }

                $this->unit = $this->unitQuery()->whereKey($this->integer('unit_id'))->first();
                abort_if($this->unit === null, 404);

                $this->holder = $this->resolveHolder();
                abort_if($this->holder === null, 404);
                $this->authorizeHolder($this->holder);

                $label = $this->unitLabel();
                $number = trim((string) $this->input('target'));
                $this->target = $this->unitQuery()->whereRaw("LOWER({$this->numberColumn()}) = ?", [mb_strtolower($number)])->first();

                if ($this->target === null) {
                    $validator->errors()->add('target', "There is no {$label} {$number} in this property.");

                    return;
                }

                if ($this->target->is($this->unit)) {
                    $validator->errors()->add('target', "They are already in {$label} {$number}. Choose another {$label}.");

                    return;
                }

                if (in_array($this->target->status, self::OUT_OF_SERVICE, true)) {
                    $validator->errors()->add('target', ucfirst($label)." {$number} is not in service, so nobody can move into it.");

                    return;
                }

                $unitName = ucfirst($label);

                if ($this->input('mode') !== 'swap') {
                    if (($occupant = $this->occupant($this->holder, $this->unit, $this->target)) !== null) {
                        $validator->errors()->add('target', "{$unitName} {$number} is still occupied by {$occupant}. It is not empty. Use Swap to switch them.");
                    }

                    return;
                }

                $holders = $this->holdersOn($this->target);

                if ($holders->isEmpty()) {
                    return;
                }

                if ($holders->count() > 1) {
                    $validator->errors()->add('target', "{$unitName} {$number} is booked by more than one tenant ({$holders->map(fn ($holder) => self::name($holder))->join(', ')}), so it cannot be swapped.");

                    return;
                }

                $this->otherHolder = $holders->first();

                if ($this->otherHolder->is($this->holder)) {
                    $validator->errors()->add('target', "{$unitName} {$number} is under the same ".($this->holder instanceof Contract ? 'contract' : 'rental').', so there is nothing to swap.');

                    return;
                }

                $this->authorizeHolder($this->otherHolder);

                if (($occupant = $this->occupant($this->holder, $this->unit, $this->target, $this->otherHolder)) !== null) {
                    $validator->errors()->add('target', "{$unitName} {$number} is also booked by {$occupant}, so it cannot be swapped.");

                    return;
                }

                if (($occupant = $this->occupant($this->otherHolder, $this->target, $this->unit, $this->holder)) !== null) {
                    $validator->errors()->add('target', "{$unitName} {$this->number($this->unit)} is also booked by {$occupant}, so it cannot be swapped.");
                }
            },
        ];
    }

    /**
     * The unit the holder is in now.
     */
    public function unit(): Room|Shop|Apartment
    {
        return $this->unit;
    }

    /**
     * The empty unit the holder moves into.
     */
    public function target(): Room|Shop|Apartment
    {
        return $this->target;
    }

    /**
     * The contract or short-term rental that moves.
     */
    public function holder(): Contract|RoomRental
    {
        return $this->holder;
    }

    /**
     * On a swap, the contract or rental in the other unit, which moves the
     * other way. Null for a plain move.
     */
    public function otherHolder(): Contract|RoomRental|null
    {
        return $this->otherHolder;
    }

    /**
     * A unit's number, such as "104".
     */
    public function number(Room|Shop|Apartment $unit): string
    {
        return $unit->{$this->numberColumn()};
    }

    /**
     * A holder as messages name it, such as "Al Hajar Contracting (CON-2026-0004)".
     */
    public static function name(Contract|RoomRental $holder): string
    {
        return "{$holder->client->name} (".($holder instanceof Contract ? $holder->contract_number : $holder->rental_number).')';
    }

    /**
     * "room", "shop" or "apartment", as messages name the unit.
     */
    public function unitLabel(): string
    {
        return match ($this->input('kind')) {
            'rooms' => 'room',
            'shops' => 'shop',
            'apartments' => 'apartment',
        };
    }

    /**
     * A contract (draft or running) with a line still on the unit, or a
     * running short-term rental holding the room. Null when it does not
     * hold the unit any more, or never did.
     */
    private function resolveHolder(): Contract|RoomRental|null
    {
        if ($this->input('holder') === 'rental') {
            if (! $this->unit instanceof Room) {
                return null;
            }

            return RoomRental::query()
                ->where('company_id', $this->companyId())
                ->active()
                ->whereHas('rooms', fn (Builder $rooms) => $rooms->whereKey($this->unit->id))
                ->find($this->integer('holder_id'));
        }

        $contract = Contract::query()
            ->where('company_id', $this->companyId())
            ->whereIn('status', ['draft', 'active'])
            ->find($this->integer('holder_id'));

        return $contract !== null && $contract->linesStillOn($this->unit)->isNotEmpty() ? $contract : null;
    }

    /**
     * Only someone who may edit contracts moves a contract, and only
     * someone who may edit rentals moves a rental.
     */
    private function authorizeHolder(Contract|RoomRental $holder): void
    {
        abort_unless($this->user()->can($holder instanceof Contract ? 'contracts.edit' : 'rentals.edit'), 403);
    }

    /**
     * Every contract (draft or running) with a line still on the unit and
     * every running short-term rental holding it.
     *
     * @return Collection<int, Contract|RoomRental>
     */
    private function holdersOn(Room|Shop|Apartment $unit): Collection
    {
        $contracts = Contract::query()
            ->whereIn('status', ['draft', 'active'])
            ->whereHas('lines', fn (Builder $lines) => $lines->where(Contract::unitColumn($unit), $unit->id)->whereDate('end_date', '>=', today()))
            ->with('client:id,name')
            ->get();

        $rentals = $unit instanceof Room
            ? $unit->roomRentals()->active()->with('client:id,name')->get()
            : collect();

        return collect($contracts)->concat($rentals)->values();
    }

    /**
     * Who else holds `$to` while `$holder` would be in it, named as
     * name(), or null when nobody does; `$except` (the other side of a
     * swap) is left out. A contract keeps a unit from today (or its later
     * start) to the end of its lines on `$from`; a short-term rental keeps
     * it until it is ended.
     */
    private function occupant(Contract|RoomRental $holder, Room|Shop|Apartment $from, Room|Shop|Apartment $to, Contract|RoomRental|null $except = null): ?string
    {
        $since = CarbonImmutable::today();
        $until = null;

        if ($holder instanceof Contract) {
            $lines = $holder->linesStillOn($from);
            $since = CarbonImmutable::parse(max($since->toDateString(), $lines->min('start_date')->toDateString()));
            $until = CarbonImmutable::parse($lines->max('end_date'));
        }

        $contractLine = ContractLine::query()
            ->where(Contract::unitColumn($to), $to->id)
            ->whereDate('end_date', '>=', $since)
            ->when($until, fn (Builder $query, CarbonImmutable $until) => $query->whereDate('start_date', '<=', $until))
            ->whereHas('contract', fn (Builder $contracts) => $contracts->whereIn('status', ['draft', 'active']))
            ->when($except instanceof Contract, fn (Builder $query) => $query->whereNot('contract_id', $except->id))
            ->with('contract.client:id,name')
            ->first();

        if ($contractLine !== null) {
            return self::name($contractLine->contract);
        }

        if (! $to instanceof Room) {
            return null;
        }

        /** @var RoomRental|null $rental */
        $rental = $to->roomRentals()
            ->active()
            ->when($until, fn (Builder $query, CarbonImmutable $until) => $query->whereDate('room_rentals.start_date', '<=', $until))
            ->when($except instanceof RoomRental, fn (Builder $query) => $query->whereKeyNot($except->id))
            ->with('client:id,name')
            ->first();

        return $rental ? self::name($rental) : null;
    }

    /**
     * The property's units of the kind being moved.
     *
     * @return Builder<Room>|Builder<Shop>|Builder<Apartment>
     */
    private function unitQuery(): Builder
    {
        /** @var Property $property */
        $property = $this->route('property');
        $model = match ($this->input('kind')) {
            'rooms' => Room::class,
            'shops' => Shop::class,
            'apartments' => Apartment::class,
        };

        return $model::query()->where('property_id', $property->id);
    }

    private function numberColumn(): string
    {
        return match ($this->input('kind')) {
            'rooms' => 'room_number',
            'shops' => 'shop_number',
            'apartments' => 'apartment_number',
        };
    }
}
