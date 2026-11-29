<?php

namespace App\Http\Requests\Concerns;

use App\Models\Occupancy;
use App\Models\Property;
use Illuminate\Support\Collection;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Changes to a property's saved rooms, shops and apartments, sent with the
 * edit form. `unit_edits.{kind}` is keyed the way the form keys its boxes:
 * a saved unit's edit carries its `id` and new number, how many it sleeps
 * (bedrooms for an apartment) and area; a unit added on its own has no
 * `id` and also brings its floor or block (and a room its type).
 * `removed_units.{kind}` lists the ids of units to remove.
 */
trait ValidatesUnitEdits
{
    /**
     * How each kind of unit is named in error messages.
     *
     * @var array<string, string>
     */
    private const UNIT_LABELS = ['rooms' => 'Room', 'shops' => 'Shop', 'apartments' => 'Apartment'];

    /**
     * A property being added has no saved units to change. A unit being
     * removed needs no edit, so its edit is dropped before validation.
     */
    protected function prepareUnitEdits(?Property $property): void
    {
        if ($property === null) {
            $this->merge(['unit_edits' => [], 'removed_units' => []]);

            return;
        }

        $edits = $this->input('unit_edits');

        if (! is_array($edits)) {
            return;
        }

        foreach ($edits as $kind => $kindEdits) {
            $removed = array_map('strval', (array) $this->input("removed_units.{$kind}", []));

            if (is_array($kindEdits) && $removed !== []) {
                $edits[$kind] = array_filter($kindEdits, fn (mixed $edit) => ! is_array($edit) || ! in_array((string) ($edit['id'] ?? ''), $removed, true));
            }
        }

        $this->merge(['unit_edits' => $edits]);
    }

    /**
     * @return array<string, array<mixed>>
     */
    protected function unitEditRules(?Property $property): array
    {
        if ($property === null) {
            return [];
        }

        $rules = ['unit_edits' => ['array'], 'removed_units' => ['array']];

        foreach (array_keys(Property::UNIT_NUMBER_COLUMNS) as $kind) {
            $ids = $property->{$kind}()->pluck('id')->all();

            $rules += [
                "unit_edits.{$kind}" => ['array', 'max:10000'],
                "unit_edits.{$kind}.*.id" => ['nullable', 'integer', Rule::in($ids)],
                "unit_edits.{$kind}.*.number" => ['required', 'string', 'max:25'],
                "unit_edits.{$kind}.*.floor_number" => ['nullable', 'integer', 'between:-5,200'],
                "unit_edits.{$kind}.*.block" => ['nullable', 'string', 'max:50'],
                "unit_edits.{$kind}.*.area_sqm" => ['nullable', 'numeric', 'gt:0', 'max:10000'],
                "removed_units.{$kind}" => ['array'],
                "removed_units.{$kind}.*" => ['integer', 'distinct', Rule::in($ids)],
            ];
        }

        return [
            ...$rules,
            'unit_edits.rooms.*.capacity' => ['required', 'integer', 'between:1,100'],
            'unit_edits.rooms.*.room_type_id' => ['nullable', 'required_without:unit_edits.rooms.*.id', 'integer', Rule::exists('room_types', 'id')],
            'unit_edits.apartments.*.bedrooms' => ['required', 'integer', 'between:0,20'],
        ];
    }

    /**
     * Units with records pointing at them can't be removed, and a room
     * can't sleep fewer than the people staying in it today.
     */
    protected function checkUnitEdits(Validator $validator, Property $property): void
    {
        $removed = array_filter((array) $this->input('removed_units', []));

        if ($removed !== []) {
            $inUse = $property->unitsInUse();

            foreach (Property::UNIT_NUMBER_COLUMNS as $kind => $column) {
                $blocked = array_intersect($inUse[$kind], array_map('intval', $removed[$kind] ?? []));

                if ($blocked !== []) {
                    $numbers = $property->{$kind}()->whereKey($blocked)->orderBy($column)->pluck($column)->join(', ');
                    $validator->errors()->add("removed_units.{$kind}", self::UNIT_LABELS[$kind]." {$numbers} can't be removed: it has contracts, stays or maintenance on record.");
                }
            }
        }

        $roomEdits = collect($this->input('unit_edits.rooms', []))->filter(fn (array $edit) => isset($edit['id']));

        if ($roomEdits->isEmpty()) {
            return;
        }

        $staying = Occupancy::query()
            ->current()
            ->whereIn('room_id', $roomEdits->pluck('id'))
            ->toBase()
            ->selectRaw('room_id, count(*) as people')
            ->groupBy('room_id')
            ->pluck('people', 'room_id');

        foreach ($roomEdits as $key => $edit) {
            $people = (int) ($staying[$edit['id']] ?? 0);

            if ((int) $edit['capacity'] < $people) {
                $validator->errors()->add("unit_edits.rooms.{$key}.capacity", "{$people} people are staying in room {$edit['number']}, so it must sleep at least {$people}.");
            }
        }
    }

    /**
     * The numbers a kind's saved units will keep: those of the units that
     * are neither removed nor edited, in lower case.
     *
     * @return list<string>
     */
    protected function keptUnitNumbers(Property $property, string $kind): array
    {
        $changedIds = [
            ...array_map('intval', (array) $this->input("removed_units.{$kind}", [])),
            ...$this->editsOf($kind)->pluck('id')->filter()->map(fn (mixed $id) => (int) $id)->all(),
        ];

        return $property->{$kind}()
            ->whereKeyNot($changedIds)
            ->pluck(Property::UNIT_NUMBER_COLUMNS[$kind])
            ->map(fn (string $number) => mb_strtolower($number))
            ->all();
    }

    /**
     * Each edit's number must be free: not kept by another saved unit, nor
     * taken by an earlier edit. Returns the numbers now taken.
     *
     * @param  list<string>  $taken
     * @return list<string>
     */
    protected function checkEditedNumbers(Validator $validator, string $kind, array $taken): array
    {
        foreach ($this->editsOf($kind) as $key => $edit) {
            $number = mb_strtolower($edit['number']);

            if (in_array($number, $taken, true)) {
                $validator->errors()->add("unit_edits.{$kind}.{$key}.number", self::UNIT_LABELS[$kind]." {$edit['number']} already exists in this property.");
            }

            $taken[] = $number;
        }

        return $taken;
    }

    /**
     * How many units the edits add and remove overall.
     */
    protected function unitEditBalance(): int
    {
        $added = collect(array_keys(Property::UNIT_NUMBER_COLUMNS))
            ->sum(fn (string $kind) => $this->editsOf($kind)->reject(fn (array $edit) => isset($edit['id']))->count());
        $removed = collect((array) $this->input('removed_units', []))->sum(fn (mixed $ids) => count((array) $ids));

        return $added - $removed;
    }

    /**
     * @return Collection<array-key, array<string, mixed>>
     */
    private function editsOf(string $kind): Collection
    {
        return collect($this->input("unit_edits.{$kind}", []));
    }

    /**
     * @return array<string, string>
     */
    protected function unitEditAttributes(): array
    {
        return [
            'unit_edits.rooms.*.number' => 'room number',
            'unit_edits.shops.*.number' => 'shop number',
            'unit_edits.apartments.*.number' => 'apartment number',
            'unit_edits.*.*.floor_number' => 'floor',
            'unit_edits.*.*.block' => 'block',
            'unit_edits.*.*.area_sqm' => 'area',
            'unit_edits.rooms.*.capacity' => 'people',
            'unit_edits.rooms.*.room_type_id' => 'room type',
            'unit_edits.apartments.*.bedrooms' => 'bedrooms',
        ];
    }
}
