<?php

namespace App\Models;

use App\Models\Concerns\HasCheques;
use App\Models\Concerns\HasDocumentNumber;
use App\Models\Concerns\LimitedToCamps;
use Carbon\CarbonImmutable;
use Database\Factories\HeadLeaseFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * The operator renting a property from a landlord. Its terms produce a
 * schedule of cheques issued to the landlord, one per instalment. The
 * security deposit is kept apart from it: paid in cash or by bank transfer,
 * or by an open cheque the landlord holds, usually with no date.
 */
#[Fillable([
    'ejari_number',
    'start_date',
    'end_date',
    'annual_rent',
    'payments_per_year',
    'security_deposit',
    'notice_period_days',
    'status',
    'notes',
])]
class HeadLease extends Model
{
    /** @use HasFactory<HeadLeaseFactory> */
    use HasCheques, HasDocumentNumber, HasFactory, LimitedToCamps, SoftDeletes;

    public const NUMBER_PREFIX = 'HL';

    public const NUMBER_COLUMN = 'lease_number';

    public const STATUSES = ['draft', 'active', 'expired', 'terminated'];

    /**
     * Leases that keep their property in use: one running, or a renewal
     * being drawn up.
     */
    public const CURRENT_STATUSES = ['draft', 'active'];

    /**
     * How many cheques a year the rent can be split into.
     */
    public const PAYMENTS_PER_YEAR = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

    /**
     * How the security deposit can be paid.
     */
    public const DEPOSIT_METHODS = ['cash', 'bank_transfer', 'cheque'];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'start_date' => 'date',
            'end_date' => 'date',
            'annual_rent' => 'decimal:2',
            'payments_per_year' => 'integer',
            'security_deposit' => 'decimal:2',
            'deposit_cheque_date' => 'date',
            'notice_period_days' => 'integer',
        ];
    }

    /**
     * A lease that is added, ends, is renewed or moves to another property
     * updates whether its property is active.
     */
    protected static function booted(): void
    {
        static::saved(function (HeadLease $lease): void {
            if ($lease->wasRecentlyCreated || $lease->wasChanged(['status', 'property_id'])) {
                Property::syncStatusWithLeases(array_values(array_filter([$lease->property_id, $lease->getOriginal('property_id')])));
            }
        });
    }

    /**
     * Rent cheques go to the landlord.
     */
    public function chequeDirection(): string
    {
        return 'issued';
    }

    /**
     * The security deposit is not one of the lease's cheques.
     */
    protected function plansDepositCheque(): bool
    {
        return false;
    }

    /**
     * Each rent cheque is an equal share of the annual rent.
     */
    public function plannedChequeAmount(CarbonImmutable $from, CarbonImmutable $to): float
    {
        return round((float) $this->annual_rent / $this->payments_per_year, 2);
    }

    /**
     * Each lease year holds `payments_per_year` instalments, falling whole
     * months from the start date: evenly when the count divides twelve
     * (every three months for four a year), otherwise as evenly as whole
     * months allow (five a year fall 0, 2, 4, 7 and 9 months in).
     *
     * @return list<array{0: CarbonImmutable, 1: CarbonImmutable}>
     */
    protected function chequePeriods(): array
    {
        $start = $this->start_date->toImmutable()->startOfDay();
        $end = $this->end_date->toImmutable()->startOfDay();
        $perYear = $this->payments_per_year;
        $monthsIn = fn (int $index) => 12 * intdiv($index, $perYear) + intdiv(12 * ($index % $perYear), $perYear);
        $periods = [];

        for ($index = 0; $index < 600; $index++) {
            $from = $start->addMonthsNoOverflow($monthsIn($index));

            if ($from->gt($end)) {
                break;
            }

            $to = $start->addMonthsNoOverflow($monthsIn($index + 1))->subDay();
            $periods[] = [$from, $to->gt($end) ? $end : $to];
        }

        return $periods;
    }

    /**
     * Record how the security deposit was paid: in cash or by bank transfer,
     * with a photo of the receipt or the transfer, or by a cheque handed to
     * the landlord, with its number, bank, photos and a date only when it is
     * not an open cheque. A photo is kept until it is replaced or removed,
     * or the deposit is paid another way. No deposit clears it all.
     *
     * @param  array{method?: ?string, cheque_number?: ?string, bank_name?: ?string, cheque_date?: ?string, front_image?: ?UploadedFile, back_image?: ?UploadedFile, remove_front_image?: bool, remove_back_image?: bool}  $payment
     */
    public function recordDeposit(array $payment): void
    {
        $method = (float) $this->security_deposit > 0 ? ($payment['method'] ?? null) : null;
        $isCheque = $method === 'cheque';
        $wasCheque = $this->deposit_method === 'cheque';
        $cheque = fn (string $field) => $isCheque && filled($payment[$field] ?? null) ? trim((string) $payment[$field]) : null;

        $this->forceFill([
            'deposit_method' => $method,
            'deposit_cheque_number' => $cheque('cheque_number'),
            'deposit_bank_name' => $cheque('bank_name'),
            'deposit_cheque_date' => $cheque('cheque_date'),
        ]);

        foreach (['front' => $method !== null, 'back' => $isCheque] as $side => $hasPlace) {
            $column = "deposit_{$side}_image_path";
            $file = $payment["{$side}_image"] ?? null;
            $isStale = ! $hasPlace || $file instanceof UploadedFile || ! empty($payment["remove_{$side}_image"]) || ($side === 'front' && $wasCheque !== $isCheque);

            if ($this->{$column} && $isStale) {
                Storage::disk(Cheque::IMAGE_DISK)->delete($this->{$column});
                $this->{$column} = null;
            }

            if ($hasPlace && $file instanceof UploadedFile) {
                $this->{$column} = $file->storeAs(
                    "head-leases/{$this->company_id}/{$this->id}",
                    "deposit-{$side}-".Str::random(12).'.'.($file->extension() ?: 'jpg'),
                    Cheque::IMAGE_DISK,
                );
            }
        }

        $this->save();
    }

    /**
     * How the security deposit was paid, as the forms and the lease page read it.
     *
     * @return array{deposit_method: ?string, deposit_cheque_number: ?string, deposit_bank_name: ?string, deposit_cheque_date: ?string, deposit_front_image_url: ?string, deposit_back_image_url: ?string}
     */
    public function depositDetails(): array
    {
        $url = fn (string $side) => $this->{"deposit_{$side}_image_path"}
            ? route('head-leases.deposit-image', [$this, $side, 'v' => $this->updated_at?->timestamp])
            : null;

        return [
            'deposit_method' => $this->deposit_method,
            'deposit_cheque_number' => $this->deposit_cheque_number,
            'deposit_bank_name' => $this->deposit_bank_name,
            'deposit_cheque_date' => $this->deposit_cheque_date?->toDateString(),
            'deposit_front_image_url' => $url('front'),
            'deposit_back_image_url' => $url('back'),
        ];
    }

    /**
     * Copy an active lease's landlord and dates onto its property, which the
     * property pages and lease-expiry notifications read.
     */
    public function syncPropertyLease(): void
    {
        if ($this->status !== 'active') {
            return;
        }

        $this->property->update([
            'ownership_type' => 'leased',
            'landlord_id' => $this->landlord_id,
            'lease_start_date' => $this->start_date,
            'lease_end_date' => $this->end_date,
        ]);
    }

    /**
     * @return HasMany<PropertyDocument, $this>
     */
    public function documents(): HasMany
    {
        return $this->hasMany(PropertyDocument::class);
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
     * @return BelongsTo<Landlord, $this>
     */
    public function landlord(): BelongsTo
    {
        return $this->belongsTo(Landlord::class);
    }

    /**
     * @return BelongsTo<HeadLease, $this>
     */
    public function renewedFrom(): BelongsTo
    {
        return $this->belongsTo(HeadLease::class, 'renewed_from_id');
    }

    /**
     * @return HasOne<HeadLease, $this>
     */
    public function renewal(): HasOne
    {
        return $this->hasOne(HeadLease::class, 'renewed_from_id');
    }
}
