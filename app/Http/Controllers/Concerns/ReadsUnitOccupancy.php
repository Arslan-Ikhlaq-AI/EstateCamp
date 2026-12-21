<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Apartment;
use App\Models\Company;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\Property;
use App\Models\Room;
use App\Models\RoomRental;
use App\Models\Shop;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

/**
 * How full the rooms, shops and apartments are over a range of days, worked
 * out from the contracts and short-term rentals that hold them: who holds
 * each unit on the day the range is read on, and on how many of its days
 * the unit was let.
 *
 * Nobody keeps a history of units being out of service, so an empty unit
 * counts as out of service by its status today.
 */
trait ReadsUnitOccupancy
{
    public const OCCUPANCY_KINDS = ['room', 'shop', 'apartment'];

    public const OCCUPANCY_STATES = ['occupied', 'vacant', 'out_of_service'];

    /**
     * The days `$period` is measured over. `on` is the day its units are
     * read on: today, or the last day of a period gone by or the first of
     * one to come. Days still to come do not count in a period under way.
     * All time is measured on today alone.
     *
     * @param  array{from: ?string, to: ?string}  $period
     * @return array{on: CarbonImmutable, from: CarbonImmutable, to: CarbonImmutable}
     */
    protected function occupancyDays(array $period): array
    {
        $today = CarbonImmutable::today();
        $from = CarbonImmutable::parse($period['from'] ?? $today)->startOfDay();
        $to = CarbonImmutable::parse($period['to'] ?? $today)->startOfDay();

        return match (true) {
            $from->gt($today) => ['on' => $from, 'from' => $from, 'to' => $to],
            $to->lt($today) => ['on' => $to, 'from' => $from, 'to' => $to],
            default => ['on' => $today, 'from' => $from, 'to' => $today],
        };
    }

    /**
     * The company's units, or those at `$propertyId`, over `$days` (see
     * occupancyDays()). `spells` are the stretches of days the unit was let,
     * one after another joined together, as `[first day, last day or null]`.
     *
     * @param  array{on: CarbonImmutable, from: CarbonImmutable, to: CarbonImmutable}  $days
     * @param  list<string>  $kinds
     * @return Collection<int, array<string, mixed>>
     */
    protected function unitsOver(Company $company, array $days, ?int $propertyId = null, array $kinds = self::OCCUPANCY_KINDS): Collection
    {
        $holdings = $this->contractHoldings($company)->concat($this->rentalHoldings($company))->groupBy('unit');
        $relations = ['room' => 'rooms', 'shop' => 'shops', 'apartment' => 'apartments'];

        return collect($relations)
            ->only($kinds)
            ->flatMap(fn (string $relation, string $kind) => $company->{$relation}()
                ->when($propertyId !== null, fn (Builder $query) => $query->where("{$relation}.property_id", $propertyId))
                ->with('property:id,name,code')
                ->get()
                ->map(fn (Room|Shop|Apartment $unit) => $this->unitRow($kind, $unit, $holdings->get("{$kind}:{$unit->id}", collect()), $days)))
            ->sort(fn (array $a, array $b) => strnatcasecmp($a['property'], $b['property'])
                ?: array_search($a['kind'], self::OCCUPANCY_KINDS, true) <=> array_search($b['kind'], self::OCCUPANCY_KINDS, true)
                ?: strnatcasecmp($a['number'], $b['number']))
            ->values();
    }

    /**
     * What `$units` come to: how many are let, empty and out of service on
     * the day, the rate that makes, the rate over all the days, the rent the
     * let ones bring in a month and what the empty ones would.
     *
     * @param  Collection<int, array<string, mixed>>  $units
     * @return array<string, mixed>
     */
    protected function occupancyTotals(Collection $units): array
    {
        $occupied = $units->where('state', 'occupied');
        $vacant = $units->where('state', 'vacant');
        // A unit out of service is left out of the rate, unless it was let on some of the days.
        $rentable = $units->filter(fn (array $unit) => $unit['state'] !== 'out_of_service' || $unit['daysLet'] > 0);
        $days = $rentable->sum('days');

        return [
            ...Room::occupancyBreakdown($units->count(), $occupied->count(), $vacant->count()),
            'periodRate' => $days > 0 ? round($rentable->sum('daysLet') / $days * 100, 1) : null,
            'letInPeriod' => $units->where('daysLet', '>', 0)->count(),
            'newlyLet' => $units->sum('newlyLet'),
            'freed' => $units->sum('freed'),
            'people' => (int) round($units->sum('people')),
            'rent' => round($occupied->sum('rent'), 2),
            'lostRent' => round($vacant->sum('askingRent'), 2),
        ];
    }

    /**
     * How many of `$units` were let at the end of each of the `$count`
     * months up to the one `$lastDay` falls in. This month counts today,
     * and months still to come are left out.
     *
     * @param  Collection<int, array<string, mixed>>  $units
     * @return list<array{month: string, occupied: int}>
     */
    protected function occupancyTrend(Collection $units, CarbonImmutable $lastDay, int $count): array
    {
        $today = CarbonImmutable::today();
        $first = $lastDay->min($today)->startOfMonth()->subMonthsNoOverflow($count - 1);

        return array_map(function (int $offset) use ($units, $first, $today) {
            $month = $first->addMonthsNoOverflow($offset);
            $on = $month->endOfMonth()->startOfDay()->min($today)->toDateString();

            return [
                'month' => $month->format('Y-m'),
                'occupied' => $this->unitsLetOn($units, $on),
            ];
        }, range(0, $count - 1));
    }

    /**
     * How many of `$units` an agreement held on the day `$on`.
     *
     * @param  Collection<int, array<string, mixed>>  $units
     */
    protected function unitsLetOn(Collection $units, string $on): int
    {
        $let = 0;

        foreach ($units as $unit) {
            foreach ($unit['spells'] as [$first, $last]) {
                if ($first <= $on && ($last ?? $on) >= $on) {
                    $let++;

                    break;
                }
            }
        }

        return $let;
    }

    /**
     * @param  Collection<int, array<string, mixed>>  $holdings
     * @param  array{on: CarbonImmutable, from: CarbonImmutable, to: CarbonImmutable}  $days
     * @return array<string, mixed>
     */
    private function unitRow(string $kind, Room|Shop|Apartment $unit, Collection $holdings, array $days): array
    {
        $on = $days['on']->toDateString();
        [$from, $to] = [$days['from']->toDateString(), $days['to']->toDateString()];
        $held = $holdings->filter(fn (array $holding) => $holding['startsOn'] <= $on && ($holding['endsOn'] ?? $on) >= $on)->sortByDesc('startsOn')->first();
        $spells = $this->joinedSpells($holdings);
        $inDays = collect($spells)->filter(fn (array $spell) => $spell[0] <= $to && ($spell[1] ?? $to) >= $from);
        // A unit marked let without an agreement is let today, as on the other pages.
        $isMarkedLet = $days['on']->isToday() && ($kind === 'room' ? $unit->is_occupied : $unit->status === 'occupied');
        $isInService = in_array($unit->status, $kind === 'room' ? ['active'] : ['occupied', ...Property::AVAILABLE_UNIT_STATUSES], true);
        $askingRent = $unit->monthly_rent === null ? null : round((float) $unit->monthly_rent, 2);

        return [
            'key' => "{$kind}-{$unit->id}",
            'kind' => $kind,
            'id' => $unit->id,
            'number' => (string) $unit->{"{$kind}_number"},
            'floor' => $unit->floor_number,
            'block' => $unit->block,
            'propertyId' => $unit->property_id,
            'property' => (string) $unit->property?->name,
            'propertyCode' => $unit->property?->code,
            'capacity' => $kind === 'room' ? (int) $unit->capacity : null,
            'state' => match (true) {
                $held !== null || $isMarkedLet => 'occupied',
                $isInService => 'vacant',
                default => 'out_of_service',
            },
            'askingRent' => $askingRent,
            'rent' => $held['rent'] ?? ($isMarkedLet ? ($askingRent ?? 0.0) : 0.0),
            'people' => $held['people'] ?? 0.0,
            'agreement' => $held === null ? null : collect($held)->except(['unit', 'rent', 'people'])->all(),
            'days' => (int) $days['from']->diffInDays($days['to']) + 1,
            'daysLet' => (int) $inDays->sum(fn (array $spell) => CarbonImmutable::parse(max($spell[0], $from))->diffInDays(CarbonImmutable::parse(min($spell[1] ?? $to, $to))) + 1),
            'newlyLet' => $inDays->filter(fn (array $spell) => $spell[0] >= $from)->count(),
            'freed' => $inDays->filter(fn (array $spell) => $spell[1] !== null && $spell[1] <= $to && $spell[1] < today()->toDateString())->count(),
            'spells' => $spells,
        ];
    }

    /**
     * The stretches of days `$holdings` cover: those that overlap or follow
     * on the next day, such as a renewal, are one.
     *
     * @param  Collection<int, array<string, mixed>>  $holdings
     * @return list<array{0: string, 1: ?string}>
     */
    private function joinedSpells(Collection $holdings): array
    {
        $spells = [];

        foreach ($holdings->sortBy('startsOn') as $holding) {
            $last = array_key_last($spells);

            if ($last !== null && ($spells[$last][1] === null || $holding['startsOn'] <= CarbonImmutable::parse($spells[$last][1])->addDay()->toDateString())) {
                $spells[$last][1] = $spells[$last][1] === null || $holding['endsOn'] === null ? null : max($spells[$last][1], $holding['endsOn']);

                continue;
            }

            $spells[] = [$holding['startsOn'], $holding['endsOn']];
        }

        return $spells;
    }

    /**
     * Every unit a contract has held, at its line's rent, with its part of
     * the contract's people by how many each room sleeps.
     *
     * @return Collection<int, array<string, mixed>>
     */
    private function contractHoldings(Company $company): Collection
    {
        return $company->contracts()
            ->whereIn('status', ['active', 'ended', 'terminated'])
            // One marked terminated without a date cannot be placed in time.
            ->where(fn (Builder $query) => $query->whereNot('status', 'terminated')->orWhereNotNull('terminated_on'))
            ->with([
                'client' => fn ($query) => $query->withTrashed()->select(['id', 'name']),
                'lines.room' => fn ($query) => $query->withoutGlobalScope('camps')->withTrashed()->select(['id', 'capacity']),
            ])
            ->get()
            ->flatMap(function (Contract $contract) {
                $places = $contract->lines->sum(fn (ContractLine $line) => max(1, $line->capacity()));

                return $contract->lines->map(fn (ContractLine $line) => $this->holding(
                    "{$line->unit_type}:".$line->{"{$line->unit_type}_id"},
                    'contract',
                    $contract,
                    $contract->contract_number,
                    $line->start_date,
                    $contract->status === 'terminated' ? $line->end_date->toImmutable()->min($contract->terminated_on->toImmutable()->subDay()) : $line->end_date,
                    round((float) $line->monthly_rate, 2),
                    $contract->people_count * max(1, $line->capacity()) / max(1, $places),
                ));
            })
            ->filter(fn (array $holding) => $holding['endsOn'] >= $holding['startsOn'])
            ->toBase();
    }

    /**
     * Every unit a short-term rental has held, at its share of the rent,
     * with its part of the rental's people as contractHoldings() shares them.
     *
     * @return Collection<int, array<string, mixed>>
     */
    private function rentalHoldings(Company $company): Collection
    {
        return $company->roomRentals()
            ->with(['client' => fn ($query) => $query->withTrashed()->select(['id', 'name']), 'rooms:rooms.id,capacity,monthly_rent', 'apartments:apartments.id,monthly_rent', 'shops:shops.id,monthly_rent'])
            ->get()
            ->flatMap(function (RoomRental $rental) {
                $units = $rental->units();
                $shares = $rental->unitShares($units);
                $places = fn (Room|Shop|Apartment $unit) => $unit instanceof Room ? max(1, (int) $unit->capacity) : 1;

                return $units->map(fn (Room|Shop|Apartment $unit, int $index) => $this->holding(
                    Str::singular($unit->getTable()).":{$unit->id}",
                    'short_term',
                    $rental,
                    $rental->rental_number,
                    $rental->start_date,
                    $rental->lastDay(),
                    $shares[$index],
                    $rental->people_count * $places($unit) / $units->sum($places),
                ));
            })
            ->filter(fn (array $holding) => $holding['endsOn'] === null || $holding['endsOn'] >= $holding['startsOn'])
            ->toBase();
    }

    /**
     * @return array<string, mixed>
     */
    private function holding(string $unit, string $kind, Contract|RoomRental $agreement, string $number, CarbonInterface $startsOn, ?CarbonInterface $endsOn, float $rent, float $people): array
    {
        return [
            'unit' => $unit,
            'kind' => $kind,
            'id' => $agreement->id,
            'number' => $number,
            'clientId' => $agreement->client_id,
            'client' => $agreement->client?->name,
            'startsOn' => $startsOn->toDateString(),
            'endsOn' => $endsOn?->toDateString(),
            'rent' => $rent,
            'people' => $people,
        ];
    }
}
