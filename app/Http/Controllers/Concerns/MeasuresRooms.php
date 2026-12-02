<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Company;
use App\Models\Room;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Support\Collection;

/**
 * How full the rooms are, worked out the same way on the dashboard and in
 * the reports: rooms occupied, vacant and out of service, the rent the
 * occupied rooms bring in each month, and how many people stayed at the
 * end of each month.
 */
trait MeasuresRooms
{
    /**
     * Rooms split into occupied, available (vacant rooms that are active)
     * and out of service (vacant rooms under maintenance or inactive).
     *
     * @param  Collection<int, Room>  $rooms
     * @return array{total: int, occupied: int, available: int, outOfService: int, occupancyRate: float|null}
     */
    protected function roomOccupancy(Collection $rooms): array
    {
        return Room::occupancyBreakdown(
            $rooms->count(),
            $rooms->where('is_occupied', true)->count(),
            $rooms->filter(fn (Room $room) => $this->isAvailable($room))->count(),
        );
    }

    /**
     * Whether the room could be let today: active and vacant.
     */
    protected function isAvailable(Room $room): bool
    {
        return $room->status === 'active' && ! $room->is_occupied;
    }

    /**
     * Monthly rent currently earned: the occupied rooms at their rent.
     *
     * @param  Collection<int, Room>  $rooms
     */
    protected function rentRoll(Collection $rooms): float
    {
        return (float) $rooms->where('is_occupied', true)->sum(fn (Room $room) => (float) $room->monthly_rent);
    }

    /**
     * Monthly rent if every room in service were let.
     *
     * @param  Collection<int, Room>  $rooms
     */
    protected function potentialRent(Collection $rooms): float
    {
        return (float) $rooms
            ->filter(fn (Room $room) => $room->is_occupied || $this->isAvailable($room))
            ->sum(fn (Room $room) => (float) $room->monthly_rent);
    }

    /**
     * People living under the contracts and short-term rentals running at
     * the end of each of `$months` months up to and including `$lastMonth`,
     * from the number each is for. This month counts today, and months still
     * to come are left at zero.
     *
     * @return list<array{month: string, staying: int}>
     */
    protected function stayingTrend(Company $company, CarbonInterface $lastMonth, int $months): array
    {
        $start = CarbonImmutable::parse($lastMonth)->startOfMonth()->subMonthsNoOverflow($months - 1);

        return collect(range(0, $months - 1))
            ->map(function (int $offset) use ($company, $start) {
                $month = $start->addMonthsNoOverflow($offset);
                $on = $month->isSameMonth(today()) ? today() : $month->endOfMonth()->startOfDay();

                return [
                    'month' => $month->format('Y-m'),
                    'staying' => $month->gt(today()) ? 0 : $company->peopleOn($on),
                ];
            })
            ->all();
    }

    /**
     * People moving in and out over `$period` (from and to, either open):
     * those of the contracts and short-term rentals that began in it, and
     * of those that ended in it, by the number each is for. Nobody checks
     * in, so the agreements' dates stand for the moves.
     *
     * @param  array{from: ?string, to: ?string}  $period
     * @return array{in: int, out: int}
     */
    protected function peopleMoving(Company $company, array $period): array
    {
        $within = fn (Builder|Relation $query, string $column) => (int) $query
            ->whereNotNull($column)
            ->whereDate($column, '<=', today())
            ->when($period['from'] !== null, fn ($query) => $query->whereDate($column, '>=', $period['from']))
            ->when($period['to'] !== null, fn ($query) => $query->whereDate($column, '<=', $period['to']))
            ->sum('people_count');
        $signed = fn () => $company->contracts()->whereIn('status', ['active', 'ended', 'terminated']);

        return [
            'in' => $within($signed(), 'start_date') + $within($company->roomRentals(), 'start_date'),
            'out' => $within($company->contracts()->where('status', 'terminated'), 'terminated_on')
                + $within($company->contracts()->whereIn('status', ['active', 'ended'])->whereDate('end_date', '<', today()), 'end_date')
                + $within($company->roomRentals(), 'moved_out_on'),
        ];
    }
}
