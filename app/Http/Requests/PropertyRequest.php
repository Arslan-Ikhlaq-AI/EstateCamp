<?php

namespace App\Http\Requests;

use App\Http\Controllers\PropertyController;
use App\Http\Requests\Concerns\ValidatesChequeSchedule;
use App\Http\Requests\Concerns\ValidatesLeaseDeposit;
use App\Http\Requests\Concerns\ValidatesNewLandlord;
use App\Http\Requests\Concerns\ValidatesRentFreeMonths;
use App\Http\Requests\Concerns\ValidatesUnitEdits;
use App\Http\Requests\Concerns\ValidatesVat;
use App\Models\Apartment;
use App\Models\HeadLease;
use App\Models\Property;
use App\Models\PropertyDocument;
use App\Models\PropertyType;
use App\Models\Shop;
use App\Models\UtilityMeter;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

class PropertyRequest extends FormRequest
{
    use ValidatesChequeSchedule, ValidatesLeaseDeposit, ValidatesNewLandlord, ValidatesRentFreeMonths, ValidatesUnitEdits, ValidatesVat;

    /**
     * How the required documents are named in error messages.
     *
     * @var array<string, string>
     */
    private const DOCUMENT_NAMES = [
        'tenancy_contract' => 'contract',
        'emirates_id' => 'Emirates ID',
        'trade_license' => 'trade licence',
        'passport' => 'passport',
    ];

    /**
     * Only members of a company can save properties, and only their own.
     * Another company's property answers 404 so its existence is not revealed.
     */
    public function authorize(): bool
    {
        $property = $this->route('property');

        if ($property instanceof Property && $property->company_id !== $this->user()->company_id) {
            throw new NotFoundHttpException;
        }

        return $this->user()->company_id !== null;
    }

    /**
     * The head lease terms entered with a leased property.
     */
    public const LEASE_TERMS = ['ejari_number', 'rent_free_months', 'rent_free_at', 'annual_rent', 'payments_per_year', 'security_deposit', 'notice_period_days'];

    /**
     * The VAT on the lease's rent, saved with the lease.
     */
    public const VAT_FIELDS = ['vat_type', 'vat_percentage', 'vat_years'];

    /**
     * The shared rooms counted with a property. They are numbers only, not
     * units that can be let.
     */
    public const FACILITIES = ['medical_rooms', 'kitchens', 'washrooms', 'supervisor_rooms'];

    /**
     * The older separate parts of an address, now written in the full address.
     */
    public const ADDRESS_PARTS = ['area', 'street', 'building_name'];

    /**
     * Landlord, lease and cheque details only apply to leased properties. A
     * leased property either picks one of the company's landlords
     * (`existing`) or brings the details of a new one (`new`).
     *
     * The form does not ask for the type or status: a new property is
     * worker accommodation and active, and an edited one keeps its own.
     *
     * Nor does it ask for the area, street or building on their own: they
     * are written in the one full address (the form adds an edited
     * property's old ones to it), so those columns are cleared on save.
     */
    protected function prepareForValidation(): void
    {
        $property = $this->route('property');

        if (! $this->filled('property_type_id')) {
            $this->merge(['property_type_id' => $property instanceof Property ? $property->property_type_id : PropertyType::defaultId()]);
        }

        if (! $this->filled('status')) {
            $this->merge(['status' => $property instanceof Property ? $property->status : 'active']);
        }

        if ($this->input('ownership_type') !== 'leased') {
            $this->merge([
                'landlord_mode' => null,
                'landlord_id' => null,
                'new_landlord' => null,
                'lease_start_date' => null,
                'lease_end_date' => null,
                'cheques' => [],
                'deposit_method' => null,
                ...array_fill_keys(self::VAT_FIELDS, null),
                ...array_fill_keys(self::LEASE_TERMS, null),
            ]);
        } elseif ($this->input('landlord_mode') === 'new') {
            $this->merge(['landlord_id' => null]);
            $this->normalizeNewLandlordIban();
            $this->normalizeRentFree();
        } else {
            $this->merge(['new_landlord' => null]);
            $this->normalizeRentFree();
        }

        if ($this->filled('country_code')) {
            $this->merge(['country_code' => strtoupper($this->input('country_code'))]);
        }

        $this->merge(array_fill_keys(self::ADDRESS_PARTS, null));

        $this->dropEmptyBatches();
        $this->dropEmptyMeters();
        $this->prepareUnitEdits($property instanceof Property ? $property : null);
    }

    /**
     * Floors and blocks are shared by rooms, shops and apartments, so the
     * form sends a row for every floor (or block) of every kind. A row left
     * without "how many" adds nothing there and is dropped. The other rows
     * keep their places in the list, so their errors still point at them.
     */
    private function dropEmptyBatches(): void
    {
        $units = $this->input('units');

        if (! is_array($units)) {
            return;
        }

        foreach ($units as $kind => $batches) {
            if (is_array($batches)) {
                $units[$kind] = array_filter($batches, fn (mixed $batch) => ! is_array($batch) || ! in_array($batch['count'] ?? null, [null, '', '0', 0], true));
            }
        }

        $this->merge(['units' => $units]);
    }

    /**
     * The form starts with an empty electricity and water meter row; a row
     * left without any detail adds no meter and is dropped.
     */
    private function dropEmptyMeters(): void
    {
        $meters = $this->input('meters');

        if (! is_array($meters)) {
            return;
        }

        $this->merge(['meters' => array_filter($meters, fn (mixed $meter) => ! is_array($meter)
            || isset($meter['id'])
            || collect(['meter_number', 'account_number', 'provider', 'location'])->contains(fn (string $field) => trim((string) ($meter[$field] ?? '')) !== ''))]);
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $property = $this->route('property');

        return [
            'name' => ['required', 'string', 'max:255'],
            'code' => [
                'required', 'string', 'max:50',
                Rule::unique('properties')
                    ->where('company_id', $this->user()->company_id)
                    ->whereNull('deleted_at')
                    ->ignore($property),
            ],
            'property_type_id' => ['required', 'integer', Rule::exists('property_types', 'id')],
            'status' => ['required', Rule::in(PropertyController::STATUSES)],
            'cover_image' => ['nullable', 'image', 'max:5120'],

            'country_code' => ['required', 'regex:/^[A-Z]{2}$/'],
            'city' => ['nullable', 'string', 'max:255'],
            'area' => ['nullable', 'string', 'max:255'],
            'street' => ['nullable', 'string', 'max:255'],
            'building_name' => ['nullable', 'string', 'max:255'],
            'plot_number' => ['nullable', 'string', 'max:50'],
            'makani_number' => ['nullable', 'digits:10'],
            'po_box' => ['nullable', 'string', 'max:20'],
            'address' => ['nullable', 'string', 'max:1000'],
            'latitude' => ['nullable', 'required_with:longitude', 'numeric', 'between:-90,90'],
            'longitude' => ['nullable', 'required_with:latitude', 'numeric', 'between:-180,180'],
            'map_url' => ['nullable', 'url', 'max:2048'],

            'contact_person_name' => ['nullable', 'string', 'max:255'],
            'contact_person_phone' => ['nullable', 'string', 'max:40'],

            'ownership_type' => ['nullable', Rule::in(PropertyController::OWNERSHIP_TYPES)],
            'landlord_mode' => ['nullable', 'required_if:ownership_type,leased', Rule::in(['existing', 'new'])],
            'landlord_id' => [
                'nullable',
                'required_if:landlord_mode,existing',
                'integer',
                Rule::exists('landlords', 'id')
                    ->where('company_id', $this->user()->company_id)
                    ->whereNull('deleted_at'),
            ],
            ...$this->newLandlordRules(),
            'lease_start_date' => ['nullable', 'required_if:ownership_type,leased', 'date'],
            'lease_end_date' => ['nullable', 'required_if:ownership_type,leased', 'date', 'after:lease_start_date'],
            ...$this->rentFreeRules(),
            'ejari_number' => ['nullable', 'string', 'max:50'],
            'annual_rent' => ['nullable', 'required_if:ownership_type,leased', 'numeric', 'min:0', 'max:100000000'],
            'payments_per_year' => ['nullable', 'required_if:ownership_type,leased', 'integer', Rule::in(HeadLease::PAYMENTS_PER_YEAR)],
            'security_deposit' => ['nullable', 'numeric', 'min:0', 'max:100000000'],
            'notice_period_days' => ['nullable', 'integer', 'between:0,730'],
            ...$this->chequeRules(),
            ...$this->depositRules(),
            ...$this->yearlyVatRules(),

            'notes' => ['nullable', 'string', 'max:5000'],

            'total_floors' => ['nullable', 'integer', 'between:1,200'],
            'total_units' => ['nullable', 'integer', 'between:1,10000'],
            ...array_fill_keys(self::FACILITIES, ['nullable', 'integer', 'between:0,1000']),

            'documents' => ['array', 'max:20'],
            'documents.*.id' => ['nullable', 'integer'],
            'documents.*.document_type' => ['required', Rule::in(PropertyDocument::TYPES)],
            'documents.*.title' => ['nullable', 'string', 'max:255'],
            'documents.*.document_number' => ['nullable', 'string', 'max:100'],
            'documents.*.file' => ['nullable', 'required_without:documents.*.id', 'file', 'mimes:pdf,jpg,jpeg,png,webp', 'max:10240'],
            'documents.*.issued_on' => ['nullable', 'date'],
            'documents.*.expires_on' => ['nullable', 'date', 'after_or_equal:documents.*.issued_on'],
            'documents.*.notes' => ['nullable', 'string', 'max:2000'],

            'meters' => ['array', 'max:50'],
            'meters.*.id' => ['nullable', 'integer'],
            'meters.*.kind' => ['required', Rule::in(UtilityMeter::KINDS)],
            'meters.*.meter_number' => ['required', 'string', 'max:60', 'distinct:ignore_case'],
            'meters.*.account_number' => ['nullable', 'string', 'max:60'],
            'meters.*.provider' => ['nullable', 'string', 'max:100'],
            'meters.*.location' => ['nullable', 'string', 'max:100'],

            ...$this->unitRules(),
            ...$this->unitEditRules($property instanceof Property ? $property : null),
        ];
    }

    /**
     * Rooms, shops and apartments added in batches: `count` alike units
     * numbered up from `first_number`, which must end in a digit. The form
     * sends one batch per floor or per block, so a kind can have as many
     * batches as a building has floors, up to a hundred. A batch can be as
     * large as the largest property; the property's own number of units is
     * checked after.
     *
     * @return array<string, array<mixed>>
     */
    private function unitRules(): array
    {
        $batch = fn (string $kind) => [
            "units.{$kind}" => ['array', 'max:100'],
            "units.{$kind}.*.count" => ['required', 'integer', 'between:1,10000'],
            "units.{$kind}.*.first_number" => ['required', 'string', 'max:25', 'regex:/\d$/'],
            "units.{$kind}.*.floor_number" => ['nullable', 'integer', 'between:-5,200'],
            "units.{$kind}.*.block" => ['nullable', 'string', 'max:50'],
            "units.{$kind}.*.area_sqm" => ['nullable', 'numeric', 'gt:0', 'max:10000'],
        ];

        return [
            'units' => ['nullable', 'array'],
            ...$batch('rooms'),
            'units.rooms.*.capacity' => ['required', 'integer', 'between:1,100'],
            'units.rooms.*.monthly_rent' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            ...$batch('shops'),
            'units.shops.*.shop_type' => ['nullable', Rule::in(Shop::TYPES)],
            'units.shops.*.monthly_rent' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            ...$batch('apartments'),
            'units.apartments.*.bedrooms' => ['required', 'integer', 'between:0,20'],
            'units.apartments.*.bathrooms' => ['required', 'integer', 'between:0,20'],
            'units.apartments.*.furnishing_status' => ['nullable', Rule::in(Apartment::FURNISHING_STATUSES)],
            'units.apartments.*.monthly_rent' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
        ];
    }

    /**
     * Every required document type must be listed, as a new upload or one of
     * the property's saved documents. Saved units being removed must have no
     * records. Each
     * edited or added number must be free: not kept by a unit of the same
     * kind already in the property, nor taken by an earlier edit or batch in
     * this request. The property's units, saved and new, must not outnumber
     * its unit total. And a leased property's lease must not overlap another
     * of its leases.
     *
     * @return array<int, Closure>
     */
    public function after(): array
    {
        return [
            function (Validator $validator) {
                $property = $this->route('property');
                $savedIds = $property instanceof Property ? $property->documents()->pluck('id')->all() : [];
                $listed = [];

                foreach ($this->input('documents', []) as $index => $document) {
                    if ($this->hasFile("documents.{$index}.file") || in_array((int) ($document['id'] ?? 0), $savedIds, true)) {
                        $listed[] = $document['document_type'] ?? null;
                    }
                }

                $missing = array_values(array_diff(PropertyDocument::REQUIRED_TYPES, $listed));

                if ($missing !== []) {
                    $names = array_map(fn (string $type) => self::DOCUMENT_NAMES[$type], $missing);
                    $validator->errors()->add('documents', 'Add the required documents: '.implode(', ', $names).'.');
                }
            },
            function (Validator $validator) {
                $property = $this->route('property');

                $isLeased = $this->input('ownership_type') === 'leased';

                if (! $property instanceof Property || ! $isLeased || $validator->errors()->hasAny(['lease_start_date', 'lease_end_date'])) {
                    return;
                }

                $current = $property->currentLease();
                [$from, $until] = $this->possessionFromInput('lease_start_date', 'lease_end_date');
                $overlapping = $property->headLeases()
                    ->when($current, fn ($query) => $query->whereKeyNot($current->id))
                    ->whereNot('status', 'terminated')
                    ->whereDate('possession_start_date', '<=', $until)
                    ->whereDate('possession_end_date', '>=', $from)
                    ->first();

                if ($overlapping) {
                    $validator->errors()->add('lease_start_date', "These dates overlap lease {$overlapping->lease_number} from {$overlapping->possession_start_date->format('j M Y')} to {$overlapping->possession_end_date->format('j M Y')}.");
                }
            },
            function (Validator $validator) {
                $hasUnitErrors = collect($validator->errors()->keys())
                    ->contains(fn (string $key) => Str::startsWith($key, ['units', 'unit_edits', 'removed_units']) || $key === 'total_units');

                if ($hasUnitErrors) {
                    return;
                }

                $property = $this->route('property');

                if ($property instanceof Property) {
                    $this->checkUnitEdits($validator, $property);
                }

                foreach (self::UNIT_LABELS as $kind => $label) {
                    $taken = $property instanceof Property
                        ? $this->checkEditedNumbers($validator, $kind, $this->keptUnitNumbers($property, $kind))
                        : [];

                    foreach ($this->input("units.{$kind}", []) as $index => $batch) {
                        $numbers = Property::unitNumbers($batch['first_number'], (int) $batch['count']);
                        $clash = collect($numbers)->first(fn (string $number) => in_array(mb_strtolower($number), $taken, true));

                        if ($clash !== null) {
                            $validator->errors()->add("units.{$kind}.{$index}.first_number", "{$label} {$clash} already exists in this property.");
                        }

                        $taken = [...$taken, ...array_map('mb_strtolower', $numbers)];
                    }
                }

                $totalUnits = $this->integer('total_units');

                if ($totalUnits > 0) {
                    $adding = collect($this->input('units', []))
                        ->flatten(1)
                        ->sum(fn (array $batch) => (int) $batch['count']);
                    $planned = ($property instanceof Property ? $property->unitCount() + $this->unitEditBalance() : 0) + $adding;

                    if ($planned > $totalUnits) {
                        $validator->errors()->add('total_units', "The property holds {$totalUnits} units, but it would have {$planned} rooms, shops and apartments.");
                    }
                }
            },
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'documents.*.file.required_without' => 'Upload the file.',
        ];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'property_type_id' => 'property type',
            'country_code' => 'country',
            'landlord_id' => 'landlord',
            ...$this->newLandlordAttributes(),
            'makani_number' => 'Makani number',
            'documents.*.document_type' => 'document type',
            'documents.*.file' => 'file',
            'documents.*.expires_on' => 'expiry date',
            'documents.*.issued_on' => 'issue date',
            'annual_rent' => 'annual rent',
            ...$this->rentFreeAttributes(),
            'payments_per_year' => 'payments a year',
            'notice_period_days' => 'notice period',
            'total_floors' => 'number of floors',
            'total_units' => 'number of units',
            'medical_rooms' => 'number of medical rooms',
            'kitchens' => 'number of kitchens',
            'washrooms' => 'number of washrooms',
            'supervisor_rooms' => 'number of supervisor rooms',
            'units.*.*.count' => 'how many',
            'units.*.*.first_number' => 'prefix',
            'units.*.*.floor_number' => 'floor',
            'units.*.*.block' => 'block',
            'units.*.*.area_sqm' => 'area',
            'units.rooms.*.capacity' => 'people per room',
            'meters.*.meter_number' => 'meter number',
            'meters.*.account_number' => 'account number',
            ...$this->unitEditAttributes(),
            ...$this->chequeAttributes(),
            ...$this->depositAttributes(),
        ];
    }
}
