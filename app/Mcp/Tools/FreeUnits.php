<?php

namespace App\Mcp\Tools;

use App\Http\Controllers\Concerns\ReadsUnitOccupancy;
use App\Models\Company;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\JsonSchema\Types\Type;
use Illuminate\Support\Collection;
use Laravel\Mcp\Request;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('free_units')]
#[Description('The rooms, shops and apartments that are empty today and can be let: where each is, how many people a room sleeps and the monthly rent asked for, with how many are free at each property.')]
#[IsReadOnly]
class FreeUnits extends CompanyTool
{
    use ReadsUnitOccupancy;

    protected array $permissions = ['rooms.view', 'shops.view', 'apartments.view'];

    /**
     * @return array<string, Type>
     */
    public function schema(JsonSchema $schema): array
    {
        return [
            'property' => $schema->string()->description('The name or code of one property. Leave it out for all of them.'),
            'kind' => $schema->string()->enum(self::OCCUPANCY_KINDS)->description('Only rooms, only shops or only apartments.'),
            'limit' => $schema->integer()->description('How many units to list, 50 at most. The counts are always of all of them.'),
        ];
    }

    protected function answer(Company $company, User $user, Request $request): array
    {
        $property = $this->property($company, $request->get('property'));
        $today = CarbonImmutable::today();
        $kinds = collect(self::OCCUPANCY_KINDS)
            ->filter(fn (string $kind) => $user->hasPermission("{$kind}s.view") && in_array($request->get('kind'), [null, '', $kind], true))
            ->values()
            ->all();
        $free = $this->unitsOver($company, ['on' => $today, 'from' => $today, 'to' => $today], $property?->id, $kinds)->where('state', 'vacant');
        $listed = $free->take($this->limit($request, self::MAX_ROWS));

        return [
            'currency' => $company->default_currency,
            'kindsRead' => $kinds,
            'total' => $free->count(),
            'listed' => $listed->count(),
            'byProperty' => $free->groupBy('property')->map(fn (Collection $units) => [...$units->countBy('kind')->all(), 'peopleTheySleep' => (int) $units->sum('capacity')])->all(),
            'units' => $listed->map(fn (array $unit) => [
                'kind' => $unit['kind'],
                'number' => $unit['number'],
                'property' => $unit['property'],
                'block' => $unit['block'],
                'floor' => $unit['floor'],
                'sleeps' => $unit['capacity'],
                'monthlyRent' => $unit['askingRent'],
                'page' => route("{$unit['kind']}s.show", $unit['id'], absolute: false),
            ])->values()->all(),
        ];
    }
}
