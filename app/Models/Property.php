<?php

namespace App\Models;

use App\Models\Concerns\LimitedToCamps;
use Database\Factories\PropertyFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;

#[Fillable([
    'name',
    'code',
    'property_type_id',
    'cover_image_url',
    'country_code',
    'city',
    'area',
    'street',
    'building_name',
    'plot_number',
    'makani_number',
    'po_box',
    'address',
    'latitude',
    'longitude',
    'map_url',
    'total_capacity',
    'total_rooms',
    'total_floors',
    'total_units',
    'medical_rooms',
    'kitchens',
    'washrooms',
    'supervisor_rooms',
    'contact_person_name',
    'contact_person_phone',
    'ownership_type',
    'landlord_id',
    'lease_start_date',
    'lease_end_date',
    'status',
    'notes',
])]
class Property extends Model
{
    /** @use HasFactory<PropertyFactory> */
    use HasFactory, LimitedToCamps, SoftDeletes;

    /**
     * Shop and apartment statuses that are in service but not occupied.
     *
     * @var list<string>
     */
    public const AVAILABLE_UNIT_STATUSES = ['vacant', 'reserved'];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'latitude' => 'decimal:7',
            'longitude' => 'decimal:7',
            'total_capacity' => 'integer',
            'total_floors' => 'integer',
            'total_units' => 'integer',
            'total_rooms' => 'integer',
            'medical_rooms' => 'integer',
            'kitchens' => 'integer',
            'washrooms' => 'integer',
            'supervisor_rooms' => 'integer',
            'lease_start_date' => 'date',
            'lease_end_date' => 'date',
        ];
    }

    /**
     * Add room totals from the property's rooms: `rooms_count`,
     * `occupied_rooms_count`, `available_rooms_count` (vacant rooms that are
     * active) and `rent_roll` (the monthly rent of the occupied rooms, null
     * when none is occupied).
     *
     * @param  Builder<Property>  $query
     */
    #[Scope]
    protected function withOccupancy(Builder $query): void
    {
        $query
            ->withCount([
                'rooms',
                'rooms as occupied_rooms_count' => fn (Builder $rooms) => $rooms->where('is_occupied', true),
                'rooms as available_rooms_count' => fn (Builder $rooms) => $rooms->where('status', 'active')->where('is_occupied', false),
            ])
            ->withSum(['rooms as rent_roll' => fn (Builder $rooms) => $rooms->where('is_occupied', true)], 'monthly_rent');
    }

    /**
     * Add how many shops and apartments the property has, how many of each
     * are occupied and how many are free to let (vacant or reserved):
     * `shops_count`, `occupied_shops_count`, `available_shops_count`,
     * `apartments_count`, `occupied_apartments_count` and
     * `available_apartments_count`.
     *
     * @param  Builder<Property>  $query
     */
    #[Scope]
    protected function withUnitOccupancy(Builder $query): void
    {
        $query->withCount([
            'shops',
            'shops as occupied_shops_count' => fn (Builder $shops) => $shops->where('status', 'occupied'),
            'shops as available_shops_count' => fn (Builder $shops) => $shops->whereIn('status', self::AVAILABLE_UNIT_STATUSES),
            'apartments',
            'apartments as occupied_apartments_count' => fn (Builder $apartments) => $apartments->where('status', 'occupied'),
            'apartments as available_apartments_count' => fn (Builder $apartments) => $apartments->whereIn('status', self::AVAILABLE_UNIT_STATUSES),
        ]);
    }

    /**
     * How many rooms, shops and apartments the property has.
     */
    public function unitCount(): int
    {
        return $this->rooms()->count() + $this->shops()->count() + $this->apartments()->count();
    }

    /**
     * Refresh the room count and capacity from the property's rooms.
     */
    public function recalculateTotals(): void
    {
        $this->update([
            'total_rooms' => $this->rooms()->count(),
            'total_capacity' => (int) $this->rooms()->sum('capacity'),
        ]);
    }

    /**
     * Numbers counting up from `$first`, keeping its prefix and zero padding:
     * "101" gives 101, 102, …; "G-01" gives G-01, G-02, ….
     *
     * @return list<string>
     */
    public static function unitNumbers(string $first, int $count): array
    {
        preg_match('/^(.*?)(\d+)$/', trim($first), $parts);
        [, $prefix, $digits] = $parts;

        return array_map(
            fn (int $offset) => $prefix.str_pad((string) ((int) $digits + $offset), strlen($digits), '0', STR_PAD_LEFT),
            range(0, $count - 1),
        );
    }

    /**
     * The number after the highest-numbered unit in `$numbers`, or
     * `$fallback` when none of them ends in a number.
     *
     * @param  Collection<int, string>  $numbers
     */
    public static function nextUnitNumber(Collection $numbers, string $fallback): string
    {
        $highest = $numbers
            ->filter(fn (string $number) => preg_match('/\d$/', $number) === 1)
            ->sortBy(fn (string $number) => (int) preg_replace('/^.*?(\d+)$/', '$1', $number))
            ->last();

        return $highest === null ? $fallback : self::unitNumbers($highest, 2)[1];
    }

    /**
     * The column that holds each kind of unit's number.
     */
    public const UNIT_NUMBER_COLUMNS = ['rooms' => 'room_number', 'shops' => 'shop_number', 'apartments' => 'apartment_number'];

    /**
     * What the edit form changes on a saved unit besides its number: how
     * many a room sleeps, an apartment's bedrooms, and the area.
     */
    public const UNIT_SIZE_FIELDS = ['rooms' => ['capacity', 'area_sqm'], 'shops' => ['area_sqm'], 'apartments' => ['bedrooms', 'area_sqm']];

    /**
     * Add rooms, shops and apartments in batches of alike units, each batch
     * numbered up from its `first_number` and placed on its floor or in its
     * block. The property's room totals are refreshed.
     *
     * @param  array{rooms?: list<array<string, mixed>>, shops?: list<array<string, mixed>>, apartments?: list<array<string, mixed>>}  $units
     * @return array{rooms: int, shops: int, apartments: int}
     */
    public function addUnits(array $units): array
    {
        $added = ['rooms' => 0, 'shops' => 0, 'apartments' => 0];

        foreach (array_keys($added) as $kind) {
            foreach ($units[$kind] ?? [] as $batch) {
                foreach (self::unitNumbers($batch['first_number'], (int) $batch['count']) as $number) {
                    $this->createUnit($kind, $number, $batch);
                    $added[$kind]++;
                }
            }
        }

        if ($added['rooms'] > 0) {
            $this->recalculateTotals();
        }

        return $added;
    }

    /**
     * Change the property's saved units as the edit form lists them. Units
     * in `$removed` are removed. An edit with an `id` sets that unit's number,
     * how many it sleeps (bedrooms for an apartment) and area; one without
     * an `id` adds a unit on its own, on its floor or in its block. Changed
     * numbers are cleared before they are set, so two units can swap
     * numbers. The property's room totals are refreshed.
     *
     * @param  array<string, array<array-key, array<string, mixed>>>  $edits
     * @param  array<string, list<int>>  $removed
     * @return array{added: array<string, int>, changed: array<string, int>, removed: array<string, int>}
     */
    public function changeUnits(array $edits, array $removed): array
    {
        $none = array_fill_keys(array_keys(self::UNIT_NUMBER_COLUMNS), 0);
        $counts = ['added' => $none, 'changed' => $none, 'removed' => $none];

        foreach (self::UNIT_NUMBER_COLUMNS as $kind => $column) {
            if (($removed[$kind] ?? []) !== []) {
                $counts['removed'][$kind] = $this->{$kind}()->whereKey($removed[$kind])->delete();
            }

            $kindEdits = collect($edits[$kind] ?? []);
            $byId = $kindEdits->filter(fn (array $edit) => isset($edit['id']))->keyBy('id');
            $units = $this->{$kind}()->whereKey($byId->keys()->all())->get();

            $units
                ->filter(fn (Model $unit) => $unit->{$column} !== $byId[$unit->id]['number'])
                ->each(fn (Model $unit) => $unit->forceFill([$column => "~{$unit->id}"])->saveQuietly());

            foreach ($units as $unit) {
                $edit = $byId[$unit->id];
                $unit->fill([$column => $edit['number'], ...Arr::only($edit, self::UNIT_SIZE_FIELDS[$kind])]);

                if ($unit->isDirty()) {
                    $unit->save();
                    $counts['changed'][$kind]++;
                }
            }

            foreach ($kindEdits->reject(fn (array $edit) => isset($edit['id'])) as $edit) {
                $this->createUnit($kind, $edit['number'], $edit);
                $counts['added'][$kind]++;
            }
        }

        if ($counts['added']['rooms'] + $counts['changed']['rooms'] + $counts['removed']['rooms'] > 0) {
            $this->recalculateTotals();
        }

        return $counts;
    }

    /**
     * The ids of the property's units that other records point at, so they
     * can't be removed: rooms that contracts, short-term rentals, stays or
     * maintenance jobs have used, and shops and apartments that contracts
     * or maintenance jobs have used. Ended ones count too, because their
     * invoices and history still name the unit.
     *
     * @return array{rooms: list<int>, shops: list<int>, apartments: list<int>}
     */
    public function unitsInUse(): array
    {
        $maintained = fn (string $column) => MaintenanceJob::query()->withoutGlobalScopes()->whereNotNull($column)->select($column);

        return [
            'rooms' => $this->rooms()
                ->where(fn (Builder $rooms) => $rooms
                    ->has('contractLines')
                    ->orHas('roomRentals')
                    ->orWhereIn('id', $maintained('room_id')))
                ->pluck('id')
                ->all(),
            'shops' => $this->shops()
                ->where(fn (Builder $shops) => $shops->has('contractLines')->orHas('roomRentals')->orWhereIn('id', $maintained('shop_id')))
                ->pluck('id')
                ->all(),
            'apartments' => $this->apartments()
                ->where(fn (Builder $apartments) => $apartments->has('contractLines')->orHas('roomRentals')->orWhereIn('id', $maintained('apartment_id')))
                ->pluck('id')
                ->all(),
        ];
    }

    /**
     * Create a room, shop or apartment numbered `$number`, from a batch's
     * details or those of a unit added on its own. What the form does not
     * ask for gets its usual value: no rent, shop type or furnishing, and
     * one bathroom. A room is a dormitory (see Room::booted()).
     *
     * @param  array<string, mixed>  $details
     */
    private function createUnit(string $kind, string $number, array $details): Model
    {
        $shared = [
            'block' => $details['block'] ?? null,
            'floor_number' => $details['floor_number'] ?? null,
            'area_sqm' => $details['area_sqm'] ?? null,
            'monthly_rent' => $details['monthly_rent'] ?? null,
            'amenities' => [],
        ];

        $unit = match ($kind) {
            'rooms' => new Room([
                ...$shared,
                'room_number' => $number,
                'capacity' => $details['capacity'],
                'status' => 'active',
            ]),
            'shops' => new Shop([...$shared, 'shop_number' => $number, 'shop_type' => $details['shop_type'] ?? null, 'status' => 'vacant']),
            'apartments' => new Apartment([
                ...$shared,
                'apartment_number' => $number,
                'bedrooms' => $details['bedrooms'],
                'bathrooms' => $details['bathrooms'] ?? 1,
                'furnishing_status' => $details['furnishing_status'] ?? null,
                'status' => 'vacant',
            ]),
        };

        $unit->forceFill(['property_id' => $this->id, 'company_id' => $this->company_id])->save();

        return $unit;
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * The regional office that looks after the property, if any.
     *
     * @return BelongsTo<RegionalOffice, $this>
     */
    public function regionalOffice(): BelongsTo
    {
        return $this->belongsTo(RegionalOffice::class);
    }

    /**
     * The landlord a leased property is rented from.
     *
     * @return BelongsTo<Landlord, $this>
     */
    public function landlord(): BelongsTo
    {
        return $this->belongsTo(Landlord::class);
    }

    /**
     * @return BelongsTo<PropertyType, $this>
     */
    public function propertyType(): BelongsTo
    {
        return $this->belongsTo(PropertyType::class);
    }

    /**
     * @return HasMany<Room, $this>
     */
    public function rooms(): HasMany
    {
        return $this->hasMany(Room::class);
    }

    /**
     * @return HasMany<Apartment, $this>
     */
    public function apartments(): HasMany
    {
        return $this->hasMany(Apartment::class);
    }

    /**
     * @return HasMany<Shop, $this>
     */
    public function shops(): HasMany
    {
        return $this->hasMany(Shop::class);
    }

    /**
     * The lease the property form edits: the active one, or else the latest
     * that has not been terminated.
     */
    public function currentLease(): ?HeadLease
    {
        return $this->headLeases()
            ->whereNot('status', 'terminated')
            ->orderByRaw("case when status = 'active' then 0 else 1 end")
            ->latest('start_date')
            ->first();
    }

    /**
     * Create or update the head lease behind a leased property from its
     * landlord, lease dates and the lease terms entered with it. A new lease
     * is active unless it has already ended; its cheque schedule is built,
     * and rebuilt when the dates or rent change (unless a cheque has reached
     * the bank). Cheque details and photos entered with the property, keyed
     * by place in the schedule ("rent:3"), are recorded on its cheques.
     *
     * The lease dates entered are the contract's; once the lease is saved
     * the property takes the time the lease holds it instead, widened by
     * any free months the landlord gives, which the expiry alerts read.
     *
     * @param  array{ejari_number?: ?string, rent_free_months?: ?int, rent_free_at?: ?string, annual_rent: numeric, payments_per_year: int, security_deposit?: ?numeric, notice_period_days?: ?int}  $terms
     * @param  array<string, array<string, mixed>>  $chequeEntries
     */
    public function syncHeadLease(array $terms, array $chequeEntries = [], ?User $by = null): HeadLease
    {
        $lease = $this->currentLease() ?? new HeadLease;

        $lease->fill([
            ...$terms,
            'start_date' => $this->lease_start_date,
            'end_date' => $this->lease_end_date,
        ]);
        $lease->forceFill(['property_id' => $this->id, 'landlord_id' => $this->landlord_id]);

        [, $holdsUntil] = $lease->possessionPeriod();
        $termStatus = $holdsUntil->lt(today()) ? 'expired' : 'active';

        if (! $lease->exists) {
            $lease->forceFill([
                'company_id' => $this->company_id,
                'lease_number' => HeadLease::nextNumber($this->company_id, $this->lease_start_date),
                'status' => $termStatus,
            ]);
        } elseif (in_array($lease->status, ['active', 'expired'], true)) {
            $lease->status = $termStatus;
        }

        $lease->save();

        $this->update(['lease_start_date' => $lease->possession_start_date, 'lease_end_date' => $lease->possession_end_date]);

        if ($chequeEntries !== [] || $lease->wasRecentlyCreated || $lease->wasChanged(['start_date', 'end_date', 'annual_rent', 'payments_per_year', 'security_deposit'])) {
            $lease->syncCheques($chequeEntries, $by);
        }

        return $lease;
    }

    /**
     * Make a leased property inactive once its head lease has ended
     * (expired or terminated) with no renewal or other lease running, and
     * an inactive property active again once a lease runs or it is no longer
     * leased. Properties under maintenance keep their status. Nothing else
     * makes a property inactive: the property form does not ask for one.
     *
     * @param  list<int>|null  $propertyIds  only these properties; null for every property
     * @return int how many properties changed status
     */
    public static function syncStatusWithLeases(?array $propertyIds = null): int
    {
        $leaseEnded = fn (Builder $query) => $query
            ->where('ownership_type', 'leased')
            ->whereHas('headLeases')
            ->whereDoesntHave('headLeases', fn (Builder $leases) => $leases->whereIn('status', HeadLease::CURRENT_STATUSES));

        $properties = fn () => static::query()->when($propertyIds !== null, fn (Builder $query) => $query->whereKey($propertyIds));

        $deactivated = $properties()->where('status', 'active')->where($leaseEnded)->update(['status' => 'inactive']);
        $reactivated = $properties()
            ->where('status', 'inactive')
            ->where(fn (Builder $query) => $query->whereNull('ownership_type')->orWhereNot($leaseEnded))
            ->update(['status' => 'active']);

        return $deactivated + $reactivated;
    }

    /**
     * @return HasMany<HeadLease, $this>
     */
    public function headLeases(): HasMany
    {
        return $this->hasMany(HeadLease::class);
    }

    /**
     * @return HasMany<ContractLine, $this>
     */
    public function contractLines(): HasMany
    {
        return $this->hasMany(ContractLine::class);
    }

    /**
     * @return HasMany<PropertyDocument, $this>
     */
    public function documents(): HasMany
    {
        return $this->hasMany(PropertyDocument::class);
    }

    /**
     * The property's electricity and water meters, each billed monthly.
     *
     * @return HasMany<UtilityMeter, $this>
     */
    public function utilityMeters(): HasMany
    {
        return $this->hasMany(UtilityMeter::class);
    }

    /**
     * The camps themselves.
     *
     * @param  Builder<static>  $query
     * @param  list<int>  $propertyIds
     */
    public function limitToCamps(Builder $query, array $propertyIds): void
    {
        $query->whereIn($this->qualifyColumn('id'), $propertyIds);
    }

    /**
     * Only a camp already given to the user, so they cannot add one.
     *
     * @param  list<int>  $propertyIds
     */
    public function isAtCamps(array $propertyIds): bool
    {
        return $this->exists && in_array((int) $this->getKey(), $propertyIds, true);
    }
}
