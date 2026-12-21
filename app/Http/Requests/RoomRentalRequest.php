<?php

namespace App\Http\Requests;

use App\Http\Requests\Concerns\ValidatesExtraPayments;
use App\Http\Requests\Concerns\ValidatesVat;
use App\Models\Apartment;
use App\Models\Client;
use App\Models\Company;
use App\Models\Property;
use App\Models\Room;
use App\Models\RoomRental;
use App\Models\Shop;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Renting whole rooms, apartments or shops short-term to a company or a person without a
 * contract, or changing a rental's terms. A new rental names the renter (one
 * already on file, or a new one: a company by its name and phone with any
 * other details, a person by their name, phone and ID), the property and its
 * units, and whether the first month is paid now, in cash, by transfer or
 * by cheque, with a photo proving it: the receipt, a screenshot of the
 * transfer, or both sides of the cheque. The commission and deposit are
 * paid on their own. A rental has
 * no term: it runs until it is ended. Once running, only the start date,
 * rent, commission and deposit change.
 */
class RoomRentalRequest extends CompanyScopedRequest
{
    use ValidatesExtraPayments, ValidatesVat;

    protected ?string $recordParameter = 'roomRental';

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $terms = [
            'start_date' => ['required', 'date'],
            'monthly_rent' => ['required', 'numeric', 'gt:0', 'max:10000000'],
            'vat_rate' => [Rule::requiredIf($this->input('vat_type') === 'on_top'), 'nullable', 'numeric', 'min:0', 'max:100'],
            'people_count' => ['required', 'integer', 'min:1', 'max:10000', $this->notFewerThanOccupants()],
            'security_deposit' => ['nullable', 'numeric', 'min:0', 'max:10000000'],
            ...$this->extraPaymentRules(),
            ...$this->yearlyVatRules(canBeOnTop: true),
            ...$this->vatRules('commission_'),
        ];

        if ($this->route('roomRental')) {
            return $terms;
        }

        $isNewClient = $this->input('client_mode') === 'new';
        $isNewPerson = $isNewClient && $this->input('client_type') === 'individual';
        $isPaidNow = $this->input('first_payment') === 'now' && in_array($this->input('payment_method'), RoomRental::FIRST_PAYMENT_METHODS, true);
        $isPaidByCheque = $isPaidNow && $this->input('payment_method') === 'cheque';

        return [
            'client_mode' => ['required', Rule::in(['existing', 'new'])],
            'client_type' => [Rule::requiredIf($isNewClient), 'nullable', Rule::in(Client::TYPES)],
            'client_id' => [Rule::requiredIf(! $isNewClient), 'nullable', 'integer', $this->existsInCompany('clients')],
            'new_client.name' => [Rule::requiredIf($isNewClient), 'nullable', 'string', 'max:255'],
            'new_client.phone' => [Rule::requiredIf($isNewClient), 'nullable', 'string', 'max:40'],
            'new_client.contact_person_name' => ['nullable', 'string', 'max:255'],
            'new_client.email' => ['nullable', 'email', 'max:255'],
            'new_client.trade_license_number' => ['nullable', 'string', 'max:255'],
            'new_client.tax_registration_number' => ['nullable', 'digits:15'],
            'new_client.id_type' => [Rule::requiredIf($isNewPerson), 'nullable', Rule::in(Client::ID_TYPES)],
            'new_client.id_number' => [
                Rule::requiredIf($isNewPerson), 'nullable', 'string', 'max:50',
                Rule::unique('clients', 'id_number')
                    ->where('company_id', $this->companyId())
                    ->where('id_type', $this->input('new_client.id_type'))
                    ->whereNull('deleted_at'),
            ],
            'new_client.nationality' => ['nullable', 'string', 'max:100'],
            'new_client.address' => ['nullable', 'string', 'max:2000'],
            'property_id' => ['required', 'integer', $this->existsInCompany('properties')],
            'room_ids' => ['required_without_all:apartment_ids,shop_ids', 'array', 'max:200'],
            'room_ids.*' => ['integer', 'distinct'],
            'apartment_ids' => ['array', 'max:200'],
            'apartment_ids.*' => ['integer', 'distinct'],
            'shop_ids' => ['array', 'max:200'],
            'shop_ids.*' => ['integer', 'distinct'],
            ...$terms,
            'first_payment' => ['required', Rule::in(['now', 'later'])],
            'payment_method' => ['required_if:first_payment,now', 'nullable', Rule::in(RoomRental::FIRST_PAYMENT_METHODS)],
            'payment_reference' => ['nullable', 'string', 'max:100'],
            'cheque_number' => [Rule::requiredIf($isPaidByCheque), 'nullable', 'string', 'max:30'],
            'bank_name' => [Rule::requiredIf($isPaidByCheque), 'nullable', 'string', 'max:255'],
            'cheque_date' => [Rule::requiredIf($isPaidByCheque), 'nullable', 'date'],
            'payment_front_image' => [Rule::requiredIf($isPaidNow), 'nullable', 'image', 'max:8192'],
            'payment_back_image' => [Rule::requiredIf($isPaidByCheque), 'nullable', 'image', 'max:8192'],
        ];
    }

    /**
     * A new renter keeps only the details its type has: a company no
     * personal ID, a person no trade licence, TRN or contact person.
     */
    protected function prepareForValidation(): void
    {
        if ($this->input('client_mode') !== 'new' || ! is_array($this->input('new_client'))) {
            return;
        }

        $dropped = $this->input('client_type') === 'individual'
            ? ['contact_person_name', 'trade_license_number', 'tax_registration_number']
            : ['id_type', 'id_number', 'nationality'];

        $this->merge(['new_client' => [...$this->input('new_client'), ...array_fill_keys($dropped, null)]]);
    }

    /**
     * Every unit of a new rental must be in the property, in service and free
     * of any contract or other rental.
     *
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [
            function (Validator $validator) {
                if ($validator->errors()->isNotEmpty() || $this->route('roomRental')) {
                    return;
                }

                foreach ($this->problems() as $field => $message) {
                    $validator->errors()->add($field, $message);
                }
            },
        ];
    }

    /**
     * A rental being edited can't be for fewer people than are already on it.
     */
    private function notFewerThanOccupants(): Closure
    {
        $placed = $this->route('roomRental')?->occupants()->count() ?? 0;

        return function (string $attribute, mixed $value, Closure $fail) use ($placed) {
            if ((int) $value < $placed) {
                $fail("{$placed} people are already on this rental, so it must be for at least {$placed}.");
            }
        };
    }

    /**
     * Why this rental cannot start, by field.
     *
     * @return array<string, string>
     */
    private function problems(): array
    {
        $free = RoomRental::unitsToRent(Company::findOrFail($this->companyId()));
        $models = ['rooms' => Room::class, 'apartments' => Apartment::class, 'shops' => Shop::class];
        $problems = [];

        foreach ($this->unitIds() as $kind => $ids) {
            $unit = Str::singular($kind);
            $column = Property::UNIT_NUMBER_COLUMNS[$kind];
            $units = $models[$kind]::query()->whereKey($ids)->where('property_id', $this->integer('property_id'))->get(['id', $column]);

            if ($units->count() !== count($ids)) {
                $problems["{$unit}_ids"] = "Choose {$kind} in this property.";

                continue;
            }

            $taken = $units->whereNotIn('id', $free[$kind]->pluck('id'));

            if ($taken->isNotEmpty()) {
                $problems["{$unit}_ids"] = ucfirst($unit).' '.$taken->pluck($column)->join(', ', ' and ').' is no longer free. Choose another.';
            }
        }

        return $problems;
    }

    /**
     * The ids of the units chosen, by kind (RoomRental::UNIT_KINDS).
     *
     * @return array<string, list<int>>
     */
    public function unitIds(): array
    {
        return collect(RoomRental::UNIT_KINDS)->mapWithKeys(fn (string $kind) => [$kind => $this->input(Str::singular($kind).'_ids') ?? []])->all();
    }

    /**
     * The rental's VAT as HasVat::syncVat() takes it. Sent with only a
     * `vat_rate`, it is charged on top of the rent.
     *
     * @return array{basis: ?string, rate: mixed, years: list<array{amount?: mixed, settled_on?: mixed}>}
     */
    public function rentVatTerms(): array
    {
        $terms = $this->yearlyVatTerms();

        return [...$terms, 'basis' => $terms['basis'] ?? ((float) $this->validated('vat_rate') > 0 ? 'on_top' : null)];
    }

    /**
     * The rental's terms as the model fills them. VAT adds to the rent only
     * when it is charged on top of it.
     *
     * @return array<string, mixed>
     */
    public function terms(): array
    {
        return [
            'monthly_rent' => $this->validated('monthly_rent'),
            'vat_rate' => in_array($this->validated('vat_type'), [null, 'on_top'], true) ? ($this->validated('vat_rate') ?? 0) : 0,
            'people_count' => $this->validated('people_count'),
            'security_deposit' => $this->validated('security_deposit') ?? 0,
            'start_date' => Carbon::parse($this->validated('start_date'))->toDateString(),
        ];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'client_type' => 'renter type',
            'client_id' => 'renter',
            'new_client.name' => 'name',
            'new_client.phone' => 'phone',
            'new_client.contact_person_name' => 'contact person',
            'new_client.email' => 'email',
            'new_client.trade_license_number' => 'trade licence number',
            'new_client.tax_registration_number' => 'tax registration number',
            'new_client.id_type' => 'ID type',
            'new_client.id_number' => 'ID number',
            'new_client.nationality' => 'nationality',
            'new_client.address' => 'address',
            'property_id' => 'property',
            'room_ids' => 'rooms',
            'apartment_ids' => 'apartments',
            'shop_ids' => 'shops',
            'monthly_rent' => 'monthly rent',
            'vat_rate' => 'VAT',
            'people_count' => 'number of people',
            'security_deposit' => 'security deposit',
            'payment_method' => 'payment method',
            'payment_reference' => 'reference',
            'cheque_number' => 'cheque number',
            'bank_name' => 'bank',
            'cheque_date' => 'cheque date',
            'payment_front_image' => 'photo of the payment',
            'payment_back_image' => 'back of the cheque',
            ...$this->extraPaymentAttributes(),
            ...$this->vatAttributes(),
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'room_ids.required_without_all' => 'Choose at least one room, apartment or shop.',
            'new_client.id_number.unique' => 'A client with this ID number is already on file. Choose them as an existing person.',
            'payment_front_image.required' => match ($this->input('payment_method')) {
                'bank_transfer' => 'Add a screenshot of the rent transfer.',
                'cheque' => 'Add a photo of the front of the rent cheque.',
                default => 'Add a photo of the rent receipt.',
            },
            'payment_back_image.required' => 'Add a photo of the back of the rent cheque.',
            ...$this->extraPaymentMessages(),
        ];
    }
}
