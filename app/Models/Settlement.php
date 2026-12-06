<?php

namespace App\Models;

use Database\Factories\SettlementFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Money taken out of a commission, a deposit or extra income: the day, how
 * much, and what became of it. Settled money leaves what the company holds
 * and never reaches its expenses.
 *
 * Its `type` says what became of it:
 * - `paid`: paid out, such as a deposit given back to the tenant, with who
 *   to, how, and photos proving it (the signed receipt, the transfer
 *   screenshot, or the cheque's front and back);
 * - `kept`: a deposit the company keeps for a `reason`, such as damage;
 * - `rent`: a deposit used for the agreement's last rent, made into a
 *   client payment or rent receipt paid "by deposit". `cheque_changes`
 *   keeps what that did to the contract's last cheques, to undo it.
 */
#[Fillable([
    'type',
    'settled_on',
    'amount',
    'paid_to',
    'method',
    'reason',
    'reference',
    'notes',
])]
class Settlement extends Model
{
    /** @use HasFactory<SettlementFactory> */
    use HasFactory;

    public const TYPES = ['paid', 'kept', 'rent'];

    public const METHODS = ['cash', 'bank_transfer', 'cheque'];

    /**
     * Why a deposit, or part of it, is kept.
     */
    public const KEEP_REASONS = ['damage', 'cleaning', 'bills', 'other'];

    /**
     * The kinds of money that can be settled, as the morph map names them.
     *
     * @var array<string, class-string<Commission|Deposit|ExtraIncome>>
     */
    public const KINDS = ['commission' => Commission::class, 'deposit' => Deposit::class, 'extra_income' => ExtraIncome::class];

    /**
     * The address each kind's pages and routes start with.
     */
    public const ROUTES = ['commission' => 'commissions', 'deposit' => 'deposits', 'extra_income' => 'extra-incomes'];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'settled_on' => 'date',
            'amount' => 'decimal:2',
            'cheque_changes' => 'array',
        ];
    }

    /**
     * Keep the photos proving the money was paid out: the signed receipt,
     * the transfer screenshot or a cheque's front, and a cheque's back.
     *
     * @param  array{front_image?: ?UploadedFile, back_image?: ?UploadedFile}  $photos
     */
    public function keepProof(array $photos): void
    {
        foreach (['front', 'back'] as $side) {
            $file = $photos["{$side}_image"] ?? null;

            if ($file instanceof UploadedFile) {
                $this->{"{$side}_image_path"} = $file->storeAs(
                    "settlements/{$this->company_id}/{$this->id}",
                    "{$side}-".Str::random(12).'.'.($file->extension() ?: 'jpg'),
                    Cheque::IMAGE_DISK,
                );
            }
        }

        if ($this->isDirty()) {
            $this->save();
        }
    }

    /**
     * Delete the settlement with its photos.
     */
    public function discard(): void
    {
        Storage::disk(Cheque::IMAGE_DISK)->delete(array_filter([$this->front_image_path, $this->back_image_path]));
        $this->delete();
    }

    /**
     * Where the photo of `$side` is shown, or null when there is none.
     */
    public function proofImageUrl(string $side): ?string
    {
        return $this->{"{$side}_image_path"}
            ? route(self::ROUTES[$this->settleable_type].'.settlements.proof', ['record' => $this->settleable_id, 'settlement' => $this->id, 'side' => $side, 'v' => $this->updated_at?->timestamp])
            : null;
    }

    /**
     * The commission, deposit or extra income the money came out of.
     *
     * @return MorphTo<Model, $this>
     */
    public function settleable(): MorphTo
    {
        return $this->morphTo();
    }

    /**
     * The client payment a deposit used for a contract's rent became.
     *
     * @return BelongsTo<Payment, $this>
     */
    public function payment(): BelongsTo
    {
        return $this->belongsTo(Payment::class);
    }

    /**
     * The rent receipt a deposit used for a short-term rental's rent became.
     *
     * @return BelongsTo<RentalPayment, $this>
     */
    public function rentalPayment(): BelongsTo
    {
        return $this->belongsTo(RentalPayment::class);
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
