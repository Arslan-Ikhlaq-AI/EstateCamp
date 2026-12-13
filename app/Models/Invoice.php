<?php

namespace App\Models;

use App\Models\Concerns\HasDocumentNumber;
use App\Models\Concerns\LimitedToCamps;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * What a client is charged, by `kind`:
 * - `contract`: one billing period of a contract's rent, created by
 *   Contract::generateNextInvoice(). `amount_paid` and `status` follow from
 *   the cleared payments allocated to it (recalculatePaid()).
 * - `rental`: one month of a short-term rental's rent, issued by itself as
 *   the month begins (RoomRental::syncInvoices()) and paid by its rent
 *   receipts, oldest month first.
 * - `property_income`, `commission`, `deposit`: one for each such record
 *   (HasOneInvoice), paid once its money is received.
 *
 * `billable` is the record an invoice was raised for; only contract
 * invoices have a contract and payments allocated to them. One for
 * property income may have no client and names who it is for (`bill_to`).
 * The money figures (balances, receivables, the dashboard and reports)
 * read contract invoices only (ofContracts()), as the rest is counted
 * there from its own records.
 */
#[Fillable(['issue_date', 'due_date', 'period_start', 'period_end', 'notes'])]
class Invoice extends Model
{
    use HasDocumentNumber, LimitedToCamps;

    public const NUMBER_PREFIX = 'INV';

    public const NUMBER_COLUMN = 'invoice_number';

    public const STATUSES = ['issued', 'partially_paid', 'paid', 'void'];

    public const KINDS = ['contract', 'rental', 'property_income', 'commission', 'deposit'];

    /**
     * Raise an invoice for `$billable` from its items, each with its amount
     * before VAT and its VAT rate.
     *
     * @param  array{kind: string, client_id: ?int, property_id: ?int, bill_to?: ?string, issue_date: CarbonInterface, due_date: CarbonInterface, period_start: CarbonInterface, period_end: CarbonInterface}  $header
     * @param  list<array{item_type: string, description: string, amount: float, vat_rate: float}>  $items
     */
    public static function raise(Model $billable, array $header, array $items): self
    {
        return DB::transaction(function () use ($billable, $header, $items) {
            $lines = array_map(function (array $item) {
                $amount = round($item['amount'], 2);

                return [
                    'item_type' => $item['item_type'],
                    'description' => $item['description'],
                    'quantity' => 1,
                    'unit_price' => $amount,
                    'vat_rate' => $item['vat_rate'],
                    'amount' => $amount,
                    'vat_amount' => round($amount * $item['vat_rate'] / 100, 2),
                ];
            }, $items);
            $subtotal = round(array_sum(array_column($lines, 'amount')), 2);
            $vatAmount = round(array_sum(array_column($lines, 'vat_amount')), 2);

            $invoice = new self([
                'issue_date' => $header['issue_date'],
                'due_date' => $header['due_date'],
                'period_start' => $header['period_start'],
                'period_end' => $header['period_end'],
            ]);
            $invoice->forceFill([
                'company_id' => $billable->company_id,
                'kind' => $header['kind'],
                'billable_type' => $billable->getMorphClass(),
                'billable_id' => $billable->getKey(),
                'client_id' => $header['client_id'],
                'property_id' => $header['property_id'],
                'bill_to' => $header['bill_to'] ?? null,
                'invoice_number' => self::nextNumber($billable->company_id, $header['issue_date']),
                'subtotal' => $subtotal,
                'vat_amount' => $vatAmount,
                'total' => round($subtotal + $vatAmount, 2),
                'status' => 'issued',
            ])->save();

            $now = now();
            InvoiceItem::query()->insert(array_map(
                fn (array $line) => [...$line, 'invoice_id' => $invoice->id, 'created_at' => $now, 'updated_at' => $now],
                $lines,
            ));

            return $invoice;
        });
    }

    /**
     * Whether payments are allocated to it: only a contract's are.
     */
    public function isForContract(): bool
    {
        return $this->kind === 'contract';
    }

    /**
     * Whether it bills a stretch of time rather than a one-off charge.
     */
    public function hasPeriod(): bool
    {
        return in_array($this->kind, ['contract', 'rental'], true);
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'issue_date' => 'date',
            'due_date' => 'date',
            'period_start' => 'date',
            'period_end' => 'date',
            'subtotal' => 'decimal:2',
            'vat_amount' => 'decimal:2',
            'total' => 'decimal:2',
            'amount_paid' => 'decimal:2',
        ];
    }

    /**
     * What is still owed on the invoice.
     */
    public function balance(): float
    {
        return $this->status === 'void' ? 0.0 : round((float) $this->total - (float) $this->amount_paid, 2);
    }

    /**
     * Unpaid money past its due date.
     */
    public function isOverdue(): bool
    {
        return $this->balance() > 0 && $this->due_date->lt(today());
    }

    /**
     * Refresh `amount_paid` and `status` from the allocations of cleared
     * payments. Pending cheques and bounced payments do not count.
     */
    public function recalculatePaid(): void
    {
        if ($this->status === 'void') {
            return;
        }

        $paid = round((float) $this->allocations()
            ->whereHas('payment', fn (Builder $payments) => $payments->where('status', 'cleared'))
            ->sum('amount'), 2);
        $total = (float) $this->total;

        $status = match (true) {
            $paid >= $total => 'paid',
            $paid > 0 => 'partially_paid',
            default => 'issued',
        };

        $this->forceFill(['amount_paid' => min($paid, $total), 'status' => $status])->save();
    }

    /**
     * Set what has been paid on an invoice not under a contract, which has
     * no payments allocated to it.
     */
    public function recordPaid(float $paid): void
    {
        if ($this->status === 'void') {
            return;
        }

        $total = (float) $this->total;
        $paid = round(min(max($paid, 0), $total), 2);

        $this->forceFill([
            'amount_paid' => $paid,
            'status' => match (true) {
                $paid >= $total => 'paid',
                $paid > 0 => 'partially_paid',
                default => 'issued',
            },
        ])->save();
    }

    /**
     * Cancel an invoice issued by mistake. Its period can then be invoiced again.
     *
     * @throws ValidationException When payments are allocated to it.
     */
    public function void(): void
    {
        if ($this->allocations()->exists()) {
            throw ValidationException::withMessages(['invoice' => 'Remove the payments allocated to this invoice before voiding it.']);
        }

        $this->forceFill(['status' => 'void', 'amount_paid' => 0])->save();
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * @return BelongsTo<Contract, $this>
     */
    public function contract(): BelongsTo
    {
        return $this->belongsTo(Contract::class);
    }

    /**
     * @return BelongsTo<Client, $this>
     */
    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    /**
     * @return BelongsTo<Property, $this>
     */
    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }

    /**
     * The record the invoice was raised for: a contract, short-term rental,
     * property income, commission or deposit.
     *
     * @return MorphTo<Model, $this>
     */
    public function billable(): MorphTo
    {
        return $this->morphTo();
    }

    /**
     * @return HasMany<InvoiceItem, $this>
     */
    public function items(): HasMany
    {
        return $this->hasMany(InvoiceItem::class);
    }

    /**
     * @return HasMany<PaymentAllocation, $this>
     */
    public function allocations(): HasMany
    {
        return $this->hasMany(PaymentAllocation::class);
    }

    /**
     * Invoices of a contract's rent, the ones the money figures read.
     *
     * @param  Builder<Invoice>  $query
     */
    #[Scope]
    protected function ofContracts(Builder $query): void
    {
        $query->where($this->qualifyColumn('kind'), 'contract');
    }

    /**
     * Invoices under the camps' contracts, and the others at the camps.
     *
     * @param  Builder<static>  $query
     * @param  list<int>  $propertyIds
     */
    public function limitToCamps(Builder $query, array $propertyIds): void
    {
        $query->where(fn (Builder $query) => $query
            ->whereHas('contract')
            ->orWhere(fn (Builder $query) => $query->whereNull($this->qualifyColumn('contract_id'))->whereIn($this->qualifyColumn('property_id'), $propertyIds)));
    }

    /**
     * Raised under a contract at the camps; the others follow the record
     * they were raised for, which has already been checked.
     *
     * @param  list<int>  $propertyIds
     */
    public function isAtCamps(array $propertyIds): bool
    {
        return $this->contract_id === null || $this->contract()->exists();
    }
}
