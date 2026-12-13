<?php

namespace App\Http\Requests;

use App\Models\Contract;
use App\Models\Property;
use App\Models\RentalPayment;
use App\Models\RoomRental;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/**
 * Money collected on a property's billing tab or payments page: what a
 * contract's client or a short-term rental's renter paid today towards
 * its bill up to the end of the period on screen (`through`). A
 * short-term rental can also hand over a cheque, which goes into the
 * cheque register with its number, bank and date and counts once it is
 * submitted; a contract's cheques are set up on the contract.
 *
 * A short-term rental's payment also notes the day it was paid (today
 * when left out), a reference and a note. Money paid into the bank needs
 * a photo of the transfer or receipt, and a cheque both its photos, as
 * collecting a cheque does everywhere.
 */
class BillingPaymentRequest extends CompanyScopedRequest
{
    public const METHODS = ['cash', 'bank_transfer', 'card'];

    /**
     * How a short-term rental can pay: the same ways, or by cheque.
     */
    public const RENTAL_METHODS = [...self::METHODS, 'cheque'];

    public const ACCOUNTS = ['contract', 'rental'];

    protected ?string $recordParameter = 'property';

    /**
     * Recording what is due is section 3 of the property payments page, open
     * only to those allowed to work there.
     */
    public function authorize(): bool
    {
        return parent::authorize() && Gate::allows('property_payments.unpaid_cash');
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $isCheque = $this->input('method') === 'cheque';
        $isRental = $this->input('account') === 'rental';
        $isBank = in_array($this->input('method'), RentalPayment::BANK_METHODS, true);

        return [
            'account' => ['required', Rule::in(self::ACCOUNTS)],
            'account_id' => ['required', 'integer'],
            'amount' => ['required', 'numeric', 'gt:0', 'max:100000000'],
            'method' => ['required', Rule::in($this->input('account') === 'rental' ? self::RENTAL_METHODS : self::METHODS)],
            'through' => ['required', 'date'],
            'cheque_number' => [Rule::requiredIf($isCheque), 'nullable', 'string', 'max:30'],
            'bank_name' => [Rule::requiredIf($isCheque), 'nullable', 'string', 'max:255'],
            'cheque_date' => [Rule::requiredIf($isCheque), 'nullable', 'date'],
            // A cheque has its own date; the day paid is checked against the company's today, not the server's.
            'paid_on' => [Rule::excludeIf($isCheque), 'nullable', 'date', 'before_or_equal:'.$this->companyToday()],
            'reference' => ['nullable', 'string', 'max:100'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'proof_image' => [Rule::requiredIf($isRental && $isBank), 'nullable', 'image', 'max:8192'],
            'front_image' => [Rule::requiredIf($isRental && $isCheque), 'nullable', 'image', 'max:8192'],
            'back_image' => [Rule::requiredIf($isRental && $isCheque), 'nullable', 'image', 'max:8192'],
        ];
    }

    /**
     * The cheque as RoomRental::receiveCheque() takes it, paying rent.
     *
     * @return array<string, mixed>
     */
    public function cheque(): array
    {
        return [
            ...$this->safe()->only(['cheque_date', 'amount', 'cheque_number', 'bank_name', 'notes']),
            'front_image' => $this->file('front_image'),
            'back_image' => $this->file('back_image'),
        ];
    }

    /**
     * What else the receipt notes: the day paid (today when left out), a
     * reference, a note and the proof photo.
     *
     * @return array{paid_on: string, reference: ?string, notes: ?string, proof_image: ?UploadedFile}
     */
    public function receiptDetails(): array
    {
        return [
            'paid_on' => $this->validated('paid_on') ?? $this->companyToday(),
            'reference' => $this->validated('reference'),
            'notes' => $this->validated('notes'),
            'proof_image' => $this->file('proof_image'),
        ];
    }

    /**
     * The contract renting in `$property`, or the short-term rental there,
     * that the money is for. Anything else answers 404.
     */
    public function account(Property $property): Contract|RoomRental
    {
        $id = $this->integer('account_id');

        if ($this->validated('account') === 'contract') {
            return Contract::query()
                ->where('company_id', $property->company_id)
                ->whereHas('lines', fn (Builder $lines) => $lines->where('property_id', $property->id))
                ->with('client:id,name')
                ->findOrFail($id);
        }

        return RoomRental::query()->where('property_id', $property->id)->with('client:id,name')->findOrFail($id);
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'account_id' => 'account',
            'through' => 'bill period',
            'cheque_number' => 'cheque number',
            'bank_name' => 'bank',
            'cheque_date' => 'cheque date',
            'paid_on' => 'date paid',
            'proof_image' => 'transfer or receipt photo',
            'front_image' => 'front photo',
            'back_image' => 'back photo',
        ];
    }
}
