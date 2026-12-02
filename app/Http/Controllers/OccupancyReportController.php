<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\FiltersByPeriod;
use App\Http\Controllers\Concerns\MeasuresRooms;
use App\Http\Controllers\Concerns\PreparesReports;
use App\Models\Company;
use App\Models\Contract;
use App\Models\Property;
use App\Models\Room;
use App\Models\RoomRental;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The occupancy report: how full each property and kind of room is today,
 * the rent the occupied rooms bring in against what a full house would,
 * how many people live under each client's contracts and rentals, who moved
 * in and out over a period, a year of people living there, and the vacant
 * rooms. People are counted from the number each contract and short-term
 * rental is for; nobody checks in.
 */
class OccupancyReportController extends Controller
{
    use FiltersByPeriod, MeasuresRooms, PreparesReports;

    /**
     * Months in the trend, ending with the period's last month.
     */
    private const TREND_MONTHS = 12;

    public function __invoke(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Reports/Occupancy', ['company' => null]);
        }

        $period = $this->periodFilter($request, 'this_month');
        $rooms = $company->rooms()
            ->with(['property:id,name,code', 'roomType:id,name,slug'])
            ->orderBy('property_id')
            ->orderBy('room_number')
            ->get();
        $agreements = $company->contracts()->runningOn()->with('client:id,name,client_type')->get(['id', 'client_id', 'people_count'])
            ->concat($company->roomRentals()->runningOn()->with('client:id,name,client_type')->get(['id', 'client_id', 'people_count']));
        $moving = $this->peopleMoving($company, $period);

        return Inertia::render('Reports/Occupancy', [
            'company' => $this->reportCompany($company),
            'prepared' => $this->preparedBy($company, $request),
            'period' => $period,
            'summary' => [
                'properties' => $company->properties()->count(),
                'rooms' => $rooms->count(),
                'roomOccupancy' => $this->roomOccupancy($rooms),
                'staying' => (int) $agreements->sum('people_count'),
                'rentRoll' => $this->rentRoll($rooms),
                'potentialRent' => $this->potentialRent($rooms),
                'movedIn' => $moving['in'],
                'movedOut' => $moving['out'],
            ],
            'properties' => $company->properties()
                ->orderBy('name')
                ->get(['id', 'name', 'code', 'status'])
                ->map(fn (Property $property) => $this->unitDetails($rooms->where('property_id', $property->id), [
                    'id' => $property->id,
                    'name' => $property->name,
                    'code' => $property->code,
                    'status' => $property->status,
                ]))
                ->all(),
            'roomTypes' => $rooms
                ->groupBy('room_type_id')
                ->map(fn (Collection $typeRooms) => $this->unitDetails($typeRooms, [
                    'slug' => $typeRooms->first()->roomType->slug,
                    'name' => $typeRooms->first()->roomType->name,
                ]))
                ->sortByDesc('rooms')
                ->values()
                ->all(),
            'clients' => $agreements
                ->filter(fn (Contract|RoomRental $agreement) => $agreement->client !== null && $agreement->people_count > 0)
                ->groupBy('client_id')
                ->map(fn (Collection $held) => [
                    'id' => $held->first()->client->id,
                    'name' => $held->first()->client->name,
                    'type' => $held->first()->client->client_type,
                    'staying' => (int) $held->sum('people_count'),
                    'agreements' => $held->count(),
                ])
                ->sortBy([['staying', 'desc'], ['name', 'asc']])
                ->values()
                ->all(),
            'trend' => $this->stayingTrend($company, CarbonImmutable::parse($period['to'] ?? today()), self::TREND_MONTHS),
            'vacancies' => $rooms
                ->filter(fn (Room $room) => $this->isAvailable($room))
                ->map(fn (Room $room) => [
                    'id' => $room->id,
                    'property' => $room->property->name,
                    'propertyCode' => $room->property->code,
                    'number' => $room->room_number,
                    'type' => $room->roomType->name,
                    'capacity' => $room->capacity,
                    'monthlyRent' => $room->monthly_rent === null ? null : (float) $room->monthly_rent,
                ])
                ->values()
                ->all(),
        ]);
    }

    /**
     * A group of rooms (a property's, or one kind's) with how full it is and its rent.
     *
     * @param  Collection<int, Room>  $rooms
     * @param  array<string, mixed>  $details
     * @return array<string, mixed>
     */
    private function unitDetails(Collection $rooms, array $details): array
    {
        return [
            ...$details,
            'rooms' => $rooms->count(),
            'roomOccupancy' => $this->roomOccupancy($rooms),
            'rentRoll' => $this->rentRoll($rooms),
            'potentialRent' => $this->potentialRent($rooms),
        ];
    }
}
