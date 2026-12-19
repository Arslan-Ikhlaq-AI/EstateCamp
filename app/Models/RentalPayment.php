<?php

namespace App\Models;

use App\Models\Concerns\HasDocumentNumber;
use App\Models\Concerns\LimitedToCamps;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;

/**
 * A receipt for money an individual paid towards their room rental: rent
 * (noting the months it paid for) or another charge. Deposits are extra
 * payments; old deposit receipts stay voided. A receipt is never deleted; one made by mistake, or whose cheque
 * bounced, is voided and stops counting. Cash stays with whoever took it
 * (`cash_holder`) until an admin receives it: the camp boss's cash is
 * settled in the property's handover, an area manager's on its own row;
 * cash an admin takes is with the company at once.
 * Money paid into the bank counts as revenue only once an admin finds it
 * in the account; one not found is sent back to the camp boss. A
 * receipt can keep a photo proving it was paid: the cash receipt or a
 * screenshot of the transfer, private like cheque photos. Rent receipts
 * pay the rental's monthly invoices, so saving one sets them again.
 */
#[Fillable(['paid_on', 'amount', 'purpose', 'method', 'reference', 'notes'])]
class RentalPayment extends Model
{
    use HasDocumentNumber, LimitedToCamps;

    public const NUMBER_PREFIX = 'RR';

    public const NUMBER_COLUMN = 'receipt_number';

    public const PURPOSES = ['rent', 'other'];

    public const METHODS = RoomRental::PAYMENT_METHODS;

    /**
     * Every method a receipt can have, for lists and filters: rent paid
     * from the deposit too.
     */
    public const LISTED_METHODS = [...self::METHODS, Payment::FROM_DEPOSIT];

    public const STATUSES = ['cleared', 'void'];

    /**
     * Ways of paying into the company's bank that an admin checks against
     * the account before the money counts as revenue.
     */
    public const BANK_METHODS = ['bank_transfer', 'card'];

    /**
     * Who can hold cash once it is taken (see User::cashHolder()). Cash
     * from before this was recorded has none and is the camp boss's.
     */
    public const CASH_HOLDERS = ['camp_boss', 'area_manager', 'admin'];

    protected static function booted(): void
    {
        static::saved(function (self $payment): void {
            if ($payment->wasRecentlyCreated || $payment->wasChanged(['status', 'amount', 'purpose'])) {
                $payment->rental()->withoutGlobalScopes()->first()?->refreshInvoicePayments();
            }
        });
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'paid_on' => 'date',
            'period_start' => 'date',
            'period_end' => 'date',
            'voided_on' => 'date',
            'handed_over_at' => 'datetime',
            'verified_at' => 'datetime',
            'amount' => 'decimal:2',
        ];
    }

    public function isVoid(): bool
    {
        return $this->status === 'void';
    }

    /**
     * Whether this is cash still with whoever collected it: not voided and
     * not yet confirmed as handed over to the company.
     */
    public function awaitsHandover(): bool
    {
        return $this->method === 'cash' && ! $this->isVoid() && $this->handed_over_at === null;
    }

    /**
     * Whether this is cash the camp boss took, theirs to hand over in the
     * property's cash handover: not an area manager's or an admin's.
     */
    public function isCampBossCash(): bool
    {
        return $this->method === 'cash' && ! in_array($this->cash_holder, ['area_manager', 'admin'], true);
    }

    /**
     * Whether this is cash an area manager took and still holds, until an
     * admin receives it from them.
     */
    public function isWithAreaManager(): bool
    {
        return $this->awaitsHandover() && $this->cash_holder === 'area_manager';
    }

    /**
     * Keep only cash the camp boss took (see isCampBossCash()).
     *
     * @param  Builder<static>  $query
     */
    public static function whereCampBossCash(Builder $query): void
    {
        $query->where('method', 'cash')->where(fn (Builder $holder) => $holder->whereNull('cash_holder')->orWhere('cash_holder', 'camp_boss'));
    }

    /**
     * An admin has the cash in hand: it is with the company from now on.
     */
    public function handOver(User $to): void
    {
        $this->forceFill(['handed_over_at' => now(), 'handed_over_to' => $to->id])->save();
    }

    /**
     * Whether this is money paid into the bank that an admin has not yet
     * found in the account: it is on the bill, but not in the revenue.
     */
    public function awaitsVerification(): bool
    {
        return in_array($this->method, self::BANK_METHODS, true) && ! $this->isVoid() && $this->verified_at === null;
    }

    /**
     * An admin found the money in the bank: it now counts as revenue.
     */
    public function verify(User $by): void
    {
        $this->forceFill(['verified_at' => now(), 'verified_by' => $by->id, 'sent_back_by' => null])->save();
    }

    /**
     * An admin could not find the money in the bank and sends it back to
     * the camp boss: the receipt is voided, so the rental owes it again.
     */
    public function sendBack(User $by, ?string $reason = null): void
    {
        $this->forceFill(['verified_at' => null, 'verified_by' => null, 'sent_back_by' => $by->id]);
        $this->void(today(), filled($reason) ? $reason : 'Sent back by an admin: not found in the bank.');
    }

    /**
     * Keep only receipts that count as revenue: anything but bank
     * payments an admin has not found in the account yet.
     *
     * @param  Builder<static>|QueryBuilder  $query
     */
    public static function whereCountsAsRevenue(Builder|QueryBuilder $query, string $table = 'rental_payments'): void
    {
        $query->where(fn ($counts) => $counts->whereNotIn("{$table}.method", self::BANK_METHODS)->orWhereNotNull("{$table}.verified_at"));
    }

    /**
     * Keep a photo proving this was paid, on the private disk cheque photos use.
     */
    public function keepProof(UploadedFile $photo): void
    {
        $this->forceFill([
            'proof_image_path' => $photo->storeAs("rental-payments/{$this->company_id}/{$this->id}", 'proof-'.Str::random(12).'.'.($photo->extension() ?: 'jpg'), Cheque::IMAGE_DISK),
        ])->save();
    }

    /**
     * Where staff open the proof photo, or null when there is none.
     */
    public function proofImageUrl(): ?string
    {
        return $this->proof_image_path ? route('rental-payments.proof', ['rentalPayment' => $this->id, 'v' => $this->updated_at?->timestamp]) : null;
    }

    /**
     * Stop the receipt counting, keeping it on record with why.
     */
    public function void(CarbonInterface $on, ?string $reason = null): void
    {
        if ($this->isVoid()) {
            return;
        }

        $this->forceFill(['status' => 'void', 'voided_on' => $on, 'void_reason' => filled($reason) ? trim($reason) : null])->save();
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * @return BelongsTo<RoomRental, $this>
     */
    public function rental(): BelongsTo
    {
        return $this->belongsTo(RoomRental::class, 'room_rental_id');
    }

    /**
     * The cheque this receipt came from, when it was paid by cheque.
     *
     * @return BelongsTo<Cheque, $this>
     */
    public function cheque(): BelongsTo
    {
        return $this->belongsTo(Cheque::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function receivedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'received_by');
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

    /**
     * The admin who found this money in the bank.
     *
     * @return BelongsTo<User, $this>
     */
    public function verifiedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by');
    }

    /**
     * The admin who sent this back to the camp boss, not finding it in the bank.
     *
     * @return BelongsTo<User, $this>
     */
    public function sentBackBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sent_back_by');
    }

    /**
     * Receipts from the camps' short-term rentals.
     *
     * @param  Builder<static>  $query
     * @param  list<int>  $propertyIds
     */
    public function limitToCamps(Builder $query, array $propertyIds): void
    {
        $query->whereHas('rental');
    }

    /**
     * Paid towards a rental at the camps.
     *
     * @param  list<int>  $propertyIds
     */
    public function isAtCamps(array $propertyIds): bool
    {
        return $this->rental()->exists();
    }
}
