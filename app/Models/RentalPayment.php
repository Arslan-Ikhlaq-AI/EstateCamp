<?php

namespace App\Models;

use App\Models\Concerns\HasDocumentNumber;
use App\Models\Concerns\LimitedToCamps;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;

/**
 * A receipt for money an individual paid towards their room rental: rent
 * (noting the months it paid for) or another charge. Deposits are extra
 * payments; old deposit receipts stay voided. A receipt is never deleted; one made by mistake, or whose cheque
 * bounced, is voided and stops counting. Cash is collected on site by the
 * camp boss and stays with them until an admin confirms receiving it. A
 * receipt can keep a photo proving it was paid: the cash receipt or a
 * screenshot of the transfer, private like cheque photos.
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
