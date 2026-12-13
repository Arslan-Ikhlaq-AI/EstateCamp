<?php

namespace App\Http\Requests\Concerns;

use App\Models\MaintenanceJob;
use App\Models\MaintenanceStatus;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * What a maintenance job cost: the amount charged, how and when it was
 * paid (cash, cheque, transfer or card), the invoice number and the invoice
 * itself (a photo, screenshot or PDF), and the proof of the payment.
 *
 * A job in a finished status must have the amount and the invoice. Money
 * paid needs the day, how, the invoice and a photo as proof: the receipt
 * the vendor signed, the transfer screenshot, the card slip, or both sides
 * of the cheque.
 */
trait ValidatesMaintenanceCost
{
    /**
     * What each proof photo is, for its message.
     *
     * @var array<string, string>
     */
    private const PROOF_PHOTOS = [
        'cash' => 'a photo of the receipt the vendor signed',
        'bank_transfer' => 'a screenshot of the transfer',
        'card' => 'a photo of the card slip',
        'cheque' => 'a photo of the front of the cheque',
    ];

    /**
     * @return array<string, array<mixed>>
     */
    protected function costRules(): array
    {
        return [
            'amount' => ['nullable', 'numeric', 'min:0', 'max:100000000'],
            'payment_method' => ['nullable', Rule::in(MaintenanceJob::PAYMENT_METHODS)],
            'paid_on' => ['nullable', 'date', 'before_or_equal:'.$this->companyToday()],
            'invoice_number' => ['nullable', 'string', 'max:100'],
            'remove_invoice' => ['nullable', 'boolean'],
            'remove_payment_front_image' => ['nullable', 'boolean'],
            'remove_payment_back_image' => ['nullable', 'boolean'],
            ...$this->proofRules(),
        ];
    }

    /**
     * The invoice and the photos proving the payment.
     *
     * @return array<string, array<mixed>>
     */
    protected function proofRules(): array
    {
        return [
            'invoice' => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:10240'],
            'payment_front_image' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:10240'],
            'payment_back_image' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:10240'],
        ];
    }

    /**
     * @return array<string, string>
     */
    protected function costAttributes(): array
    {
        return [
            'amount' => 'amount charged',
            'payment_method' => 'payment method',
            'paid_on' => 'payment date',
            'invoice_number' => 'invoice number',
            'payment_front_image' => 'proof of payment',
            'payment_back_image' => 'back of the cheque',
        ];
    }

    /**
     * The cost as MaintenanceJob::recordCost() takes it, with the invoice file.
     *
     * @return array<string, mixed>
     */
    public function cost(): array
    {
        return [
            ...$this->safe()->only(['amount', 'payment_method', 'paid_on', 'invoice_number']),
            'invoice' => $this->file('invoice'),
            'remove_invoice' => $this->boolean('remove_invoice'),
            ...$this->paymentProof(),
        ];
    }

    /**
     * The proof photos as MaintenanceJob::keepPaymentProof() takes them.
     *
     * @return array{payment_front_image: ?UploadedFile, payment_back_image: ?UploadedFile, remove_payment_front_image: bool, remove_payment_back_image: bool}
     */
    public function paymentProof(): array
    {
        return [
            'payment_front_image' => $this->file('payment_front_image'),
            'payment_back_image' => $this->file('payment_back_image'),
            'remove_payment_front_image' => $this->boolean('remove_payment_front_image'),
            'remove_payment_back_image' => $this->boolean('remove_payment_back_image'),
        ];
    }

    /**
     * Check that a job going into (or already in) a finished `$status` has
     * the amount charged and an invoice: uploaded now, or on file and kept.
     */
    protected function checkFinishedJobCost(Validator $validator, ?MaintenanceStatus $status, ?MaintenanceJob $job): void
    {
        if (! $status?->isCompleted()) {
            return;
        }

        $amount = $this->has('amount') ? $this->input('amount') : $job?->amount;
        $hasInvoice = $this->file('invoice') instanceof UploadedFile || ($job?->invoice_path && ! $this->boolean('remove_invoice'));

        if (blank($amount)) {
            $validator->errors()->add('amount', 'Enter the amount charged for the work.');
        }

        if (! $hasInvoice) {
            $validator->errors()->add('invoice', 'Upload the invoice for the work.');
        }
    }

    /**
     * Check a job's payment as its cost fields give it. Paid (a payment day
     * given, or one on file when the day is not sent), it needs how it was
     * paid, the amount and its proof. `$mustBePaid` is set when the job is
     * moving to the status that records its payment.
     */
    protected function checkPayment(Validator $validator, ?MaintenanceJob $job, bool $mustBePaid = false): void
    {
        $errors = $validator->errors();
        $add = fn (string $key, string $message) => $errors->has($key) || $errors->add($key, $message);
        $paidOn = $this->has('paid_on') ? $this->input('paid_on') : $job?->paid_on;

        if (blank($paidOn)) {
            if ($mustBePaid) {
                $add('paid_on', 'Enter the day it was paid.');
            }

            return;
        }

        $method = $this->has('payment_method') ? $this->input('payment_method') : $job?->payment_method;
        $amount = $this->has('amount') ? $this->input('amount') : $job?->amount;

        if (blank($amount)) {
            $add('amount', 'Enter the amount paid.');
        }

        if (blank($method)) {
            $add('payment_method', 'Choose how it was paid.');
        }

        if (! $errors->hasAny(['paid_on', 'payment_method'])) {
            $this->checkPaymentProof($validator, $job, $method);
        }
    }

    /**
     * Check that money paid by `$method` comes with its proof: the vendor's
     * invoice, and a photo of the receipt, the transfer screenshot, the card
     * slip or both sides of the cheque. A payment already on file, made the
     * same way, keeps what it has, so one recorded before proof was asked
     * for can still be saved unchanged; a photo removed from it must be
     * replaced.
     */
    protected function checkPaymentProof(Validator $validator, ?MaintenanceJob $job, string $method): void
    {
        $errors = $validator->errors();
        $isNewPayment = ! $job?->isPaid() || $job->payment_method !== $method;
        $hasInvoice = $this->file('invoice') instanceof UploadedFile || ($job?->invoice_path && ! $this->boolean('remove_invoice'));

        if ($isNewPayment && ! $hasInvoice && ! $errors->has('invoice')) {
            $errors->add('invoice', 'Upload the invoice for the work before paying it.');
        }

        foreach ($method === 'cheque' ? ['front', 'back'] : ['front'] as $side) {
            $isRemoved = ! $isNewPayment && $job->{"payment_{$side}_image_path"} && $this->boolean("remove_payment_{$side}_image");

            if (($isNewPayment || $isRemoved) && ! $this->file("payment_{$side}_image") instanceof UploadedFile && ! $errors->has("payment_{$side}_image")) {
                $photo = $side === 'back' ? 'a photo of the back of the cheque' : self::PROOF_PHOTOS[$method];
                $errors->add("payment_{$side}_image", "Add {$photo} as proof of the payment.");
            }
        }
    }
}
