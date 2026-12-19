<?php

namespace App\Mcp\Tools;

use App\Http\Controllers\Concerns\ReadsUnitOccupancy;
use App\Mcp\Tools\Concerns\ReadsPeriods;
use App\Models\Company;
use App\Models\User;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\JsonSchema\Types\Type;
use Illuminate\Support\Collection;
use Laravel\Mcp\Request;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('occupancy_report')]
#[Description('How full the rooms, shops and apartments are: let, empty and out of service, the rate, the monthly rent the let ones bring in and the empty ones lose, for each property and kind, and how many were let at the end of each of the last twelve months.')]
#[IsReadOnly]
class OccupancyReport extends CompanyTool
{
    use ReadsPeriods, ReadsUnitOccupancy;

    protected array $permissions = ['report_occupancy.view'];

    /**
     * @return array<string, Type>
     */
    public function schema(JsonSchema $schema): array
    {
        return [
            'period' => $this->periodSchema($schema, 'this_month'),
            'property' => $schema->string()->description('The name or code of one property. Leave it out for all of them.'),
            'kind' => $schema->string()->enum(self::OCCUPANCY_KINDS)->description('Only rooms, only shops or only apartments.'),
        ];
    }

    protected function answer(Company $company, User $user, Request $request): array
    {
        $property = $this->property($company, $request->get('property'));
        $days = $this->occupancyDays($this->period($request, 'this_month'));
        $kinds = array_values(array_intersect(self::OCCUPANCY_KINDS, [$request->get('kind')])) ?: self::OCCUPANCY_KINDS;
        $units = $this->unitsOver($company, $days, $property?->id, $kinds);

        return [
            'currency' => $company->default_currency,
            'measuredOn' => $days['on']->toDateString(),
            'from' => $days['from']->toDateString(),
            'to' => $days['to']->toDateString(),
            'rates' => 'occupancyRate is on the day measured, periodRate over all the days; both in percent, units out of service left out',
            'totals' => $this->occupancyTotals($units),
            'byKind' => $units->groupBy('kind')->map(fn (Collection $group) => $this->occupancyTotals($group))->all(),
            'byProperty' => $units->groupBy('property')->map(fn (Collection $group) => $this->occupancyTotals($group))->all(),
            'letAtMonthEnd' => $this->occupancyTrend($units, $days['on'], 12),
            'page' => route('reports.occupancy', absolute: false),
        ];
    }
}
