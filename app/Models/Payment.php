<?php

namespace App\Models;

use App\Models\Concerns\HasDocumentNumber;
use App\Models\Concerns\LimitedToCamps;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

/**
 * Money received from a client, spread over its invoices through
 * PaymentAllocations. A post-dated cheque is `pending` until it clears and
 * only then counts towards those invoices.
 */
#[Fillable([
    'received_on',
    'amount',
    'method',
    'status',
    'reference',
    'cheque_number',
    'cheque_date',
    'bank_name',
    'notes',
])]
class Payment extends Model
{
    use HasDocumentNumber, LimitedToCamps;

    public const NUMBER_PREFIX = 'RCPT';

    public const NUMBER_COLUMN = 'payment_number';

    public const METHODS = ['cash', 'bank_transfer', 'cheque', 'card'];

    /**
     * The method of rent paid from the client's security deposit. It is not
     * offered as a way to pay: only using a deposit for rent records it.
     */
    public const FROM_DEPOSIT = 'deposit';

    /**
     * Every method a payment can have, for lists and filters.
     */
    public const LISTED_METHODS = [...self::METHODS, self::FROM_DEPOSIT];

    public const STATUSES = ['pending', 'cleared', 'bounced'];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'received_on' => 'date',
            'cheque_date' => 'date',
            'amount' => 'decimal:2',
        ];
    }

    /**
     * Allocate the payment to invoices and refresh what each has been paid.
     *
     * @param  array<int, float>  $amounts  Invoice id => amount; zero amounts are skipped.
     */
    public function allocate(array $amounts): void
    {
        DB::transaction(function () use ($amounts) {
            foreach ($amounts as $invoiceId => $amount) {
                if ($amount > 0) {
                    $this->allocations()->create(['invoice_id' => $invoiceId, 'client_id' => $this->client_id, 'amount' => round($amount, 2)]);
                }
            }

            $this->refreshInvoices();
        });
    }

    /**
     * Record that a cheque cleared or bounced, and refresh its invoices.
     */
    public function changeStatus(string $status): void
    {
        DB::transaction(function () use ($status) {
            $this->update(['status' => $status]);
            $this->refreshInvoices();
        });
    }

    /**
     * Delete a payment recorded by mistake, such as from a cheque marked
     * cleared that was not, and refresh the invoices it was paying.
     */
    public function discard(): void
    {
        DB::transaction(function () {
            $invoiceIds = $this->allocations()->pluck('invoice_id');

            $this->allocations()->delete();
            $this->delete();

            Invoice::query()->whereKey($invoiceIds)->get()->each->recalculatePaid();
        });
    }

    /**
     * How much of the payment is allocated to invoices.
     */
    public function allocatedAmount(): float
    {
        return round((float) $this->allocations()->sum('amount'), 2);
    }

    /**
     * Recalculate every invoice this payment is allocated to.
     */
    private function refreshInvoices(): void
    {
        Invoice::query()
            ->whereKey($this->allocations()->pluck('invoice_id'))
            ->get()
            ->each->recalculatePaid();
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * @return BelongsTo<Client, $this>
     */
    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    /**
     * The contract the payment was collected towards, when it was; what it
     * paid beyond that contract's open invoices is credit for its next ones.
     *
     * @return BelongsTo<Contract, $this>
     */
    public function contract(): BelongsTo
    {
        return $this->belongsTo(Contract::class);
    }

    /**
     * What is left of the payment after its allocations. Uses a loaded
     * `allocated` sum when present.
     */
    public function unallocatedAmount(): float
    {
        $allocated = $this->getAttribute('allocated') ?? $this->allocatedAmount();

        return round(max(0, (float) $this->amount - (float) $allocated), 2);
    }

    /**
     * The cheque this payment was made by, when it came from clearing one.
     *
     * @return BelongsTo<Cheque, $this>
     */
    public function cheque(): BelongsTo
    {
        return $this->belongsTo(Cheque::class);
    }

    /**
     * @return HasMany<PaymentAllocation, $this>
     */
    public function allocations(): HasMany
    {
        return $this->hasMany(PaymentAllocation::class);
    }

    /**
     * Payments towards the camps' contracts, or settling their invoices.
     *
     * @param  Builder<static>  $query
     * @param  list<int>  $propertyIds
     */
    public function limitToCamps(Builder $query, array $propertyIds): void
    {
        $query->where(fn (Builder $payments) => $payments->whereHas('contract')->orWhereHas('allocations', fn (Builder $allocations) => $allocations->whereHas('invoice')));
    }

    /**
     * A payment is reached through the contract or invoice it is for.
     *
     * @param  list<int>  $propertyIds
     */
    public function isAtCamps(array $propertyIds): bool
    {
        return true;
    }
}
