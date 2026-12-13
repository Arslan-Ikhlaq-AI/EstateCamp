<?php

namespace App\Models\Concerns;

use App\Models\Invoice;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Relations\MorphMany;

/**
 * A one-off charge to a client that is invoiced on its own, such as
 * property income, a commission or a security deposit. Each time the record
 * is saved its invoice follows it: one is raised when there is something to
 * charge, it is paid once the money is received, and it is voided when the
 * record is cancelled or removed. When the amount or who pays changes, the
 * old invoice is voided and a new one raised, so an invoice never changes
 * after it is issued.
 *
 * The model says what its invoice bills (invoiceTerms()).
 */
trait HasOneInvoice
{
    public static function bootHasOneInvoice(): void
    {
        static::saved(fn (self $record) => $record->syncInvoice());
        static::deleted(fn (self $record) => $record->openInvoice()?->void());
    }

    /**
     * What the invoice bills and how it stands: `isCharged` is false when
     * there is nothing to invoice, such as a cancelled record.
     *
     * @return array{kind: string, item_type: string, description: string, client_id: ?int, bill_to: ?string, property_id: ?int, issue_date: CarbonInterface, amount: float, isCharged: bool, isPaid: bool}
     */
    abstract public function invoiceTerms(): array;

    /**
     * Raise, settle or void the record's invoice to match it.
     */
    public function syncInvoice(): void
    {
        $terms = $this->invoiceTerms();
        $invoice = $this->openInvoice();
        $amount = round($terms['amount'], 2);

        if (! $terms['isCharged'] || $amount <= 0) {
            $invoice?->void();

            return;
        }

        if ($invoice && ((float) $invoice->total !== $amount || $invoice->client_id !== $terms['client_id'] || $invoice->bill_to !== $terms['bill_to'])) {
            $invoice->void();
            $invoice = null;
        }

        $invoice ??= Invoice::raise($this, [
            'kind' => $terms['kind'],
            'client_id' => $terms['client_id'],
            'property_id' => $terms['property_id'],
            'bill_to' => $terms['bill_to'],
            'issue_date' => $terms['issue_date'],
            'due_date' => $terms['issue_date'],
            'period_start' => $terms['issue_date'],
            'period_end' => $terms['issue_date'],
        ], [[
            'item_type' => $terms['item_type'],
            'description' => $terms['description'],
            'amount' => $amount,
            'vat_rate' => 0.0,
        ]]);

        $invoice->recordPaid($terms['isPaid'] ? $amount : 0.0);
    }

    /**
     * The invoice standing for the record now, if any.
     */
    public function openInvoice(): ?Invoice
    {
        return $this->invoices()->whereNot('status', 'void')->latest('id')->first();
    }

    /**
     * Every invoice raised for the record, voided ones included. Read from
     * every camp, as the record has already been checked.
     *
     * @return MorphMany<Invoice, $this>
     */
    public function invoices(): MorphMany
    {
        return $this->morphMany(Invoice::class, 'billable')->withoutGlobalScope('camps');
    }
}
