<?php

namespace App\Http\Requests\Concerns;

use App\Models\HeadLease;
use Closure;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\Rule;

/**
 * How a lease's security deposit was paid to the landlord, sent with the
 * lease: cash or a bank transfer with a photo of the receipt, or an open
 * cheque with its details, photos and, only if it has one, its date. Each
 * detail is optional, so a lease can be saved before the deposit is paid.
 */
trait ValidatesLeaseDeposit
{
    /**
     * @return array<string, array<mixed>>
     */
    protected function depositRules(): array
    {
        return [
            'deposit_method' => ['nullable', Rule::in(HeadLease::DEPOSIT_METHODS), function (string $attribute, mixed $value, Closure $fail): void {
                // The deposit is paid out to the landlord: a camp boss pays out in cash only.
                if (filled($value) && $value !== 'cash' && $this->user()?->paysOutInCashOnly()) {
                    $fail('A camp boss pays money out in cash only.');
                }
            }],
            'deposit_cheque_number' => ['nullable', 'string', 'max:30'],
            'deposit_bank_name' => ['nullable', 'string', 'max:255'],
            'deposit_cheque_date' => ['nullable', 'date'],
            'deposit_front_image' => ['nullable', 'image', 'max:8192'],
            'deposit_back_image' => ['nullable', 'image', 'max:8192'],
            'remove_deposit_front_image' => ['nullable', 'boolean'],
            'remove_deposit_back_image' => ['nullable', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    protected function depositAttributes(): array
    {
        return [
            'deposit_method' => 'deposit payment',
            'deposit_cheque_number' => 'cheque number',
            'deposit_bank_name' => 'bank',
            'deposit_cheque_date' => 'cheque date',
            'deposit_front_image' => 'photo',
            'deposit_back_image' => 'back photo',
        ];
    }

    /**
     * The deposit's payment as HeadLease::recordDeposit() takes it.
     *
     * @return array{method: ?string, cheque_number: ?string, bank_name: ?string, cheque_date: ?string, front_image: ?UploadedFile, back_image: ?UploadedFile, remove_front_image: bool, remove_back_image: bool}
     */
    public function depositPayment(): array
    {
        return [
            'method' => $this->validated('deposit_method'),
            'cheque_number' => $this->validated('deposit_cheque_number'),
            'bank_name' => $this->validated('deposit_bank_name'),
            'cheque_date' => $this->validated('deposit_cheque_date'),
            'front_image' => $this->file('deposit_front_image'),
            'back_image' => $this->file('deposit_back_image'),
            'remove_front_image' => $this->boolean('remove_deposit_front_image'),
            'remove_back_image' => $this->boolean('remove_deposit_back_image'),
        ];
    }
}
