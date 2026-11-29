<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Apartment;
use App\Models\Company;
use App\Models\Property;
use App\Models\Room;
use App\Models\Shop;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;

/**
 * How a company's properties lay out their rooms, shops or apartments, so
 * the form for one unit can ask where it goes the way the property was set
 * up: floor by floor, block by block, or simply by number.
 */
trait DescribesUnitLayouts
{
    /**
     * Each kind's model and the number its first unit gets.
     *
     * @var array<string, array{model: class-string<Model>, fallback: string}>
     */
    private const LAYOUT_KINDS = [
        'rooms' => ['model' => Room::class, 'fallback' => '101'],
        'shops' => ['model' => Shop::class, 'fallback' => 'S-01'],
        'apartments' => ['model' => Apartment::class, 'fallback' => 'A-101'],
    ];

    /**
     * Each of the company's properties' layout of its `$kind`, keyed by id.
     * Floors and blocks belong to the property, not to one kind: once its
     * rooms are on floors 1 to 5, its shops and apartments go on those
     * floors too.
     * - `mode`: block when its units of this kind have blocks, floor when
     *   they have floors, otherwise simple. A property with none of this
     *   kind yet is guessed from its other units, and is simple when it
     *   has none.
     * - `floors` and `blocks`: every floor or block any of its units are on,
     *   in order, with how many of this kind are there and the next free
     *   number there (null when there are none of this kind yet, so the
     *   form numbers it from the floor or block), and the block (or floor)
     *   of its highest-numbered unit, where the next one would go.
     * - `guessed`: whether the mode comes from the property's units rather
     *   than being the default; `count`: how many of this kind it has.
     * - `next`: the next free number after the property's highest.
     *
     * @return array<int, array{mode: string, guessed: bool, count: int, next: string, floors: list<array{floor: int, count: int, next: ?string, block: ?string}>, blocks: list<array{block: string, count: int, next: ?string, floor: ?int}>}>
     */
    protected function unitLayouts(Company $company, string $kind): array
    {
        $fallback = self::LAYOUT_KINDS[$kind]['fallback'];
        $units = collect(self::LAYOUT_KINDS)->map(fn (array $layoutKind, string $key) => $layoutKind['model']::query()
            ->where('company_id', $company->id)
            ->get(['property_id', Property::UNIT_NUMBER_COLUMNS[$key].' as number', 'floor_number', 'block'])
            ->groupBy('property_id'));

        return $company->properties()->pluck('id')->mapWithKeys(function (int $propertyId) use ($units, $kind, $fallback) {
            $own = $units[$kind]->get($propertyId, collect());
            $all = $units->flatMap(fn (Collection $kindUnits) => $kindUnits->get($propertyId, collect()));
            $taken = $own->pluck('number')->map(fn (string $number) => mb_strtolower($number))->flip()->all();
            $next = fn (Collection $group) => $this->nextFreeUnitNumber($group->pluck('number'), $taken, $fallback);
            $highest = fn (Collection $group) => $group->sortBy('number', SORT_NATURAL | SORT_FLAG_CASE)->last();
            $place = function (Collection $group, string $column, int|string $value) use ($own, $next, $highest) {
                $mine = $own->filter(fn (Model $unit) => (string) $unit->{$column} === (string) $value);

                return [
                    'count' => $mine->count(),
                    'next' => $mine->isEmpty() ? null : $next($mine),
                    'other' => $highest($mine->isEmpty() ? $group : $mine),
                ];
            };

            $floors = $all->whereNotNull('floor_number')->groupBy('floor_number')->sortKeys()
                ->map(function (Collection $group, int|string $floor) use ($place) {
                    ['count' => $count, 'next' => $next, 'other' => $highest] = $place($group, 'floor_number', $floor);

                    return ['floor' => (int) $floor, 'count' => $count, 'next' => $next, 'block' => $highest->block];
                })
                ->values()
                ->all();
            $blocks = $all->whereNotNull('block')->groupBy('block')->sortKeys(SORT_NATURAL | SORT_FLAG_CASE)
                ->map(function (Collection $group, int|string $block) use ($place) {
                    ['count' => $count, 'next' => $next, 'other' => $highest] = $place($group, 'block', $block);

                    return ['block' => (string) $block, 'count' => $count, 'next' => $next, 'floor' => $highest->floor_number];
                })
                ->values()
                ->all();

            $placed = $own->isNotEmpty() ? $own : $all;
            $mode = match (true) {
                $placed->whereNotNull('block')->isNotEmpty() => 'block',
                $placed->whereNotNull('floor_number')->isNotEmpty() => 'floor',
                default => 'simple',
            };

            return [$propertyId => [
                'mode' => $mode,
                'guessed' => $all->isNotEmpty(),
                'count' => $own->count(),
                'next' => $next($own),
                'floors' => $floors,
                'blocks' => $blocks,
            ]];
        })->all();
    }

    /**
     * The number after the highest of `$numbers` that no unit already has
     * (`$taken` holds the property's numbers in lower case, as keys).
     *
     * @param  Collection<int, string>  $numbers
     * @param  array<string, int>  $taken
     */
    private function nextFreeUnitNumber(Collection $numbers, array $taken, string $fallback): string
    {
        $candidate = Property::nextUnitNumber($numbers, $fallback);

        for ($tries = 0; isset($taken[mb_strtolower($candidate)]) && $tries < 10000; $tries++) {
            $candidate = Property::unitNumbers($candidate, 2)[1];
        }

        return $candidate;
    }
}
