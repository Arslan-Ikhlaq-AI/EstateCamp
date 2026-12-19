<?php

namespace App\Mcp\Tools;

use App\Http\Controllers\Concerns\ReadsMonthlyRent;
use App\Models\Company;
use App\Models\Property;
use App\Models\Room;
use App\Models\User;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\JsonSchema\Types\Type;
use Laravel\Mcp\Request;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('properties_search')]
#[Description('The company\'s properties (camps and buildings): where each is, how many rooms, shops and apartments it has, how full it is today, when its lease from the landlord ends, and its rent for this month: expected, received and still pending.')]
#[IsReadOnly]
class PropertiesSearch extends CompanyTool
{
    use ReadsMonthlyRent;

    protected array $permissions = ['properties.view'];

    /**
     * @return array<string, Type>
     */
    public function schema(JsonSchema $schema): array
    {
        return [
            'search' => $schema->string()->description('Part of the name, code, area or city. Leave it out for all properties.'),
            'limit' => $schema->integer()->description('How many to list, 50 at most.'),
        ];
    }

    protected function answer(Company $company, User $user, Request $request): array
    {
        $search = $this->search($request);
        $query = $company->properties()->where(fn (Builder $query) => $this->whereHolds($query, ['name', 'code', 'area', 'city', 'address'], $search));
        $total = (clone $query)->count();
        $properties = $query->with('propertyType:id,name')->withOccupancy()->withUnitOccupancy()->orderBy('name')->limit($this->limit($request, self::MAX_ROWS))->get();
        $rent = $this->rentThisMonth($company, $properties->modelKeys());

        return [
            'currency' => $company->default_currency,
            'total' => $total,
            'listed' => $properties->count(),
            'properties' => $properties->map(fn (Property $property) => [
                'name' => $property->name,
                'code' => $property->code,
                'type' => $property->propertyType?->name,
                'status' => $property->status,
                'ownership' => $property->ownership_type,
                'city' => $property->city,
                'area' => $property->area,
                'units' => [
                    'rooms' => (int) $property->rooms_count,
                    'shops' => (int) $property->shops_count,
                    'apartments' => (int) $property->apartments_count,
                    ...Room::occupancyBreakdown(
                        (int) $property->rooms_count + (int) $property->shops_count + (int) $property->apartments_count,
                        (int) $property->occupied_rooms_count + (int) $property->occupied_shops_count + (int) $property->occupied_apartments_count,
                        (int) $property->available_rooms_count + (int) $property->available_shops_count + (int) $property->available_apartments_count,
                    ),
                ],
                'landlordLeaseEndsOn' => $property->lease_end_date?->toDateString(),
                'rentThisMonth' => $rent[$property->id] ?? null,
                'page' => route('properties.show', $property, absolute: false),
            ])->all(),
        ];
    }
}
