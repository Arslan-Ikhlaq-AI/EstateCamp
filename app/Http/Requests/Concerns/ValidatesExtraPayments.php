<?php

namespace App\Http\Requests\Concerns;

use App\Models\Commission;
use App\Models\Deposit;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\Rule;

/**
 * The commission and security deposit on an agreement's form. A commission
 * is a percentage of the rent or an exact amount. Each is paid in cash, by
 * bank transfer or by cheque, or left for later, and a cheque needs its
 * number, bank and date. Money paid needs proof: a photo of the cash
 * receipt, a screenshot of the transfer, or both sides of the cheque. The
 * deposit's amount is the form's `security_deposit`.
 */
trait ValidatesExtraPayments
{
    /**
     * @return array<string, array<mixed>>
     */
    protected function extraPaymentRules(): array
    {
        $type = $this->input('commission_type');
        $hasCommission = in_array($type, ['percentage', 'amount'], true);
        $hasDeposit = (float) $this->input('security_deposit') > 0;
        $isCommissionCheque = $hasCommission && $this->input('commission_payment') === 'cheque';
        $isDepositCheque = $hasDeposit && $this->input('deposit_payment') === 'cheque';
        $paidBy = ['nullable', Rule::in([...Commission::METHODS, 'later'])];

        return [
            'commission_type' => ['nullable', Rule::in(['none', 'percentage', 'amount'])],
            'commission_rate' => [Rule::requiredIf($type === 'percentage'), 'nullable', 'numeric', 'gt:0', 'max:100'],
            'commission_amount' => [Rule::requiredIf($type === 'amount'), 'nullable', 'numeric', 'gt:0', 'max:100000000'],
            'commission_payment' => $paidBy,
            'commission_cheque_number' => [Rule::requiredIf($isCommissionCheque), 'nullable', 'string', 'max:30'],
            'commission_bank_name' => [Rule::requiredIf($isCommissionCheque), 'nullable', 'string', 'max:255'],
            'commission_cheque_date' => [Rule::requiredIf($isCommissionCheque), 'nullable', 'date'],
            ...$this->proofRules('commission', $hasCommission),
            'deposit_payment' => $paidBy,
            'deposit_cheque_number' => [Rule::requiredIf($isDepositCheque), 'nullable', 'string', 'max:30'],
            'deposit_bank_name' => [Rule::requiredIf($isDepositCheque), 'nullable', 'string', 'max:255'],
            'deposit_cheque_date' => [Rule::requiredIf($isDepositCheque), 'nullable', 'date'],
            ...$this->proofRules('deposit', $hasDeposit),
        ];
    }

    /**
     * The photos proving how the commission or deposit was paid, and the
     * saved ones to remove.
     *
     * @return array<string, array<mixed>>
     */
    private function proofRules(string $prefix, bool $isTaken): array
    {
        $rules = [];

        foreach (['front', 'back'] as $side) {
            $rules["{$prefix}_{$side}_image"] = [Rule::requiredIf($isTaken && $this->needsProofPhoto($prefix, $side)), 'nullable', 'image', 'max:8192'];
            $rules["remove_{$prefix}_{$side}_image"] = ['nullable', 'boolean'];
        }

        return $rules;
    }

    /**
     * Whether money recorded as paid needs a photo of `$side` sent now: the
     * receipt, transfer screenshot or cheque's front, and a cheque's back.
     * A payment saved before and paid the same way keeps its photo, and one
     * saved before photos were asked for may stay without. A cancelled one
     * is left alone.
     */
    private function needsProofPhoto(string $prefix, string $side): bool
    {
        $method = $this->input("{$prefix}_payment");

        if (! in_array($method, Commission::METHODS, true) || ($side === 'back' && $method !== 'cheque')) {
            return false;
        }

        $saved = $this->savedExtraPayment($prefix);

        if ($saved?->status === 'cancelled') {
            return false;
        }

        if ($saved?->status !== 'received' || $saved->method !== $method) {
            return true;
        }

        return $saved->{"{$side}_image_path"} !== null && $this->boolean("remove_{$prefix}_{$side}_image");
    }

    /**
     * The commission or deposit already saved on the agreement being changed.
     */
    private function savedExtraPayment(string $prefix): Commission|Deposit|null
    {
        $agreement = $this->recordParameter ? $this->route($this->recordParameter) : null;

        return $agreement instanceof Model ? $agreement->{$prefix}()->first() : null;
    }

    /**
     * The commission as HasExtraPayments::syncCommission() takes it.
     *
     * @return array{type: ?string, rate: mixed, amount: mixed, payment: ?string, cheque_number: ?string, bank_name: ?string, cheque_date: mixed, front_image: ?UploadedFile, back_image: ?UploadedFile, remove_front_image: bool, remove_back_image: bool}
     */
    public function commissionTerms(): array
    {
        return [
            'type' => $this->validated('commission_type'),
            'rate' => $this->validated('commission_rate'),
            'amount' => $this->validated('commission_amount'),
            'payment' => $this->validated('commission_payment'),
            'cheque_number' => $this->validated('commission_cheque_number'),
            'bank_name' => $this->validated('commission_bank_name'),
            'cheque_date' => $this->validated('commission_cheque_date'),
            ...$this->proofPhotos('commission'),
        ];
    }

    /**
     * The deposit as HasExtraPayments::syncDeposit() takes it.
     *
     * @return array{payment: ?string, cheque_number: ?string, bank_name: ?string, cheque_date: mixed, front_image: ?UploadedFile, back_image: ?UploadedFile, remove_front_image: bool, remove_back_image: bool}
     */
    public function depositTerms(): array
    {
        return [
            'payment' => $this->validated('deposit_payment'),
            'cheque_number' => $this->validated('deposit_cheque_number'),
            'bank_name' => $this->validated('deposit_bank_name'),
            'cheque_date' => $this->validated('deposit_cheque_date'),
            ...$this->proofPhotos('deposit'),
        ];
    }

    /**
     * @return array{front_image: ?UploadedFile, back_image: ?UploadedFile, remove_front_image: bool, remove_back_image: bool}
     */
    private function proofPhotos(string $prefix): array
    {
        return [
            'front_image' => $this->file("{$prefix}_front_image"),
            'back_image' => $this->file("{$prefix}_back_image"),
            'remove_front_image' => $this->boolean("remove_{$prefix}_front_image"),
            'remove_back_image' => $this->boolean("remove_{$prefix}_back_image"),
        ];
    }

    /**
     * @return array<string, string>
     */
    protected function extraPaymentAttributes(): array
    {
        return [
            'commission_type' => 'commission',
            'commission_rate' => 'commission percentage',
            'commission_amount' => 'commission amount',
            'commission_payment' => 'how the commission is paid',
            'commission_cheque_number' => 'commission cheque number',
            'commission_bank_name' => 'commission cheque bank',
            'commission_cheque_date' => 'commission cheque date',
            'commission_front_image' => 'commission photo',
            'commission_back_image' => 'commission cheque back photo',
            'deposit_payment' => 'how the deposit is paid',
            'deposit_cheque_number' => 'deposit cheque number',
            'deposit_bank_name' => 'deposit cheque bank',
            'deposit_cheque_date' => 'deposit cheque date',
            'deposit_front_image' => 'deposit photo',
            'deposit_back_image' => 'deposit cheque back photo',
        ];
    }

    /**
     * What to add when a photo is missing, in the words of how it was paid.
     *
     * @return array<string, string>
     */
    protected function extraPaymentMessages(): array
    {
        $messages = [];

        foreach (['commission', 'deposit'] as $prefix) {
            $messages["{$prefix}_front_image.required"] = match ($this->input("{$prefix}_payment")) {
                'bank_transfer' => "Add a screenshot of the {$prefix} transfer.",
                'cheque' => "Add a photo of the front of the {$prefix} cheque.",
                default => "Add a photo of the {$prefix} receipt.",
            };
            $messages["{$prefix}_back_image.required"] = "Add a photo of the back of the {$prefix} cheque.";
        }

        return $messages;
    }
}
