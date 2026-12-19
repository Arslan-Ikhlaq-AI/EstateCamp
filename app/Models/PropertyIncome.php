<?php

namespace App\Models;

use App\Models\Concerns\HasDocumentNumber;
use App\Models\Concerns\HasOneInvoice;
use App\Models\Concerns\HasVat;
use App\Models\Concerns\LimitedToCamps;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Database\Factories\PropertyIncomeFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Money a property earns besides rent that counts as revenue (PI-2026-0001),
 * such as parking, laundry or a damage charge, unlike extra income, which
 * is kept out of revenue. It has a type (TYPES) and is recorded once
 * received; one added by mistake is cancelled and no longer counts. Cash
 * taken at the property is with the camp boss until an admin confirms the
 * handover.
 *
 * The receipt is kept on the private disk and served only to the
 * company's own users.
 */
#[Fillable(['type', 'title', 'received_from', 'amount', 'received_on', 'method', 'reference', 'notes'])]
class PropertyIncome extends Model
{
    /** @use HasFactory<PropertyIncomeFactory> */
    use HasDocumentNumber, HasFactory, HasOneInvoice, HasVat, LimitedToCamps;

    public const NUMBER_PREFIX = 'PI';

    public const NUMBER_COLUMN = 'income_number';

    public const STATUSES = ['received', 'cancelled'];

    public const METHODS = MaintenanceJob::PAYMENT_METHODS;

    /**
     * Where the money comes from.
     */
    public const TYPES = [
        'parking',
        'laundry',
        'canteen',
        'utility_charges',
        'damages',
        'fines',
        'keys_cards',
        'advertising',
        'scrap_sale',
        'other',
    ];

    /**
     * The disk holding receipts.
     */
    public const RECEIPT_DISK = 'local';

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'received_on' => 'date',
            'handed_over_at' => 'datetime',
        ];
    }

    /**
     * Its invoice, to whoever paid it, paid at once as income is recorded
     * once received.
     *
     * @return array{kind: string, item_type: string, description: string, client_id: ?int, bill_to: ?string, property_id: ?int, issue_date: CarbonInterface, amount: float, isCharged: bool, isPaid: bool}
     */
    public function invoiceTerms(): array
    {
        return [
            'kind' => 'property_income',
            'item_type' => 'income',
            'description' => Str::ucfirst(str_replace('_', ' ', $this->type)).(filled($this->title) ? " · {$this->title}" : ''),
            'client_id' => null,
            'bill_to' => filled($this->received_from) ? $this->received_from : null,
            'property_id' => $this->property_id,
            'issue_date' => $this->received_on,
            'amount' => (float) $this->amount,
            'isCharged' => $this->isReceived(),
            'isPaid' => true,
        ];
    }

    /**
     * The whole income, with its VAT received the same day.
     *
     * @return list<array{start: CarbonImmutable, end: CarbonImmutable, base: float, settled_on: CarbonImmutable}>
     */
    protected function vatYears(): array
    {
        $day = $this->received_on->toImmutable();

        return [['start' => $day, 'end' => $day, 'base' => (float) $this->amount, 'settled_on' => $day]];
    }

    protected function vatCounts(): bool
    {
        return $this->isReceived();
    }

    public function isReceived(): bool
    {
        return $this->status === 'received';
    }

    /**
     * Whether the camp boss took this in cash and has not handed it over yet.
     */
    public function awaitsHandover(): bool
    {
        return $this->isReceived() && $this->method === 'cash' && $this->handed_over_at === null;
    }

    /**
     * Stop counting it, such as an income added by mistake.
     */
    public function cancel(): void
    {
        $this->forceFill(['status' => 'cancelled', 'handed_over_at' => null, 'handed_over_to' => null])->save();
    }

    /**
     * Count a cancelled income as received again.
     */
    public function restore(): void
    {
        $this->forceFill(['status' => 'received'])->save();
    }

    /**
     * Save the receipt, replacing any earlier one.
     */
    public function storeReceipt(UploadedFile $file): void
    {
        $this->removeReceipt();

        $path = $file->storeAs(
            "property-incomes/{$this->company_id}/{$this->id}",
            'receipt-'.Str::random(12).'.'.($file->extension() ?: 'pdf'),
            self::RECEIPT_DISK,
        );

        $this->forceFill(['receipt_path' => $path, 'receipt_name' => Str::limit($file->getClientOriginalName(), 250, '')])->save();
    }

    public function removeReceipt(): void
    {
        if ($this->receipt_path) {
            Storage::disk(self::RECEIPT_DISK)->delete($this->receipt_path);
            $this->forceFill(['receipt_path' => null, 'receipt_name' => null])->save();
        }
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * @return BelongsTo<Property, $this>
     */
    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /**
     * The admin who confirmed receiving this cash from the camp boss.
     *
     * @return BelongsTo<User, $this>
     */
    public function handedOverTo(): BelongsTo
    {
        return $this->belongsTo(User::class, 'handed_over_to');
    }
}
