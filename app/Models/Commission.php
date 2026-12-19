<?php

namespace App\Models;

use App\Models\Concerns\ComesWithAgreement;
use App\Models\Concerns\HasDocumentNumber;
use App\Models\Concerns\HasOneInvoice;
use App\Models\Concerns\HasSettlements;
use App\Models\Concerns\HasVat;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Database\Factories\CommissionFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

/**
 * The commission taken with a contract or a short-term rental, as a
 * percentage of the rent (`rate` keeps it) or an exact amount. It stays out
 * of payments, revenue and the reports.
 */
#[Fillable([
    'rate',
    'amount',
    'notes',
])]
class Commission extends Model
{
    /** @use HasFactory<CommissionFactory> */
    use ComesWithAgreement, HasDocumentNumber, HasFactory, HasOneInvoice, HasSettlements, HasVat;

    public const NUMBER_PREFIX = 'CM';

    public const NUMBER_COLUMN = 'commission_number';

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'rate' => 'decimal:2',
            'amount' => 'decimal:2',
            'settled_amount' => 'decimal:2',
            'received_on' => 'date',
            'cheque_date' => 'date',
        ];
    }

    /**
     * The whole commission, with its VAT received when the commission is.
     *
     * @return list<array{start: CarbonImmutable, end: CarbonImmutable, base: float, settled_on: ?CarbonImmutable}>
     */
    protected function vatYears(): array
    {
        $receivedOn = $this->status === 'pending' ? null : $this->received_on?->toImmutable();
        $day = $receivedOn ?? CarbonImmutable::parse($this->created_at ?? today())->startOfDay();

        return [['start' => $day, 'end' => $day, 'base' => (float) $this->amount, 'settled_on' => $receivedOn]];
    }

    protected function vatCounts(): bool
    {
        return $this->status !== 'cancelled';
    }

    /**
     * Its invoice, to the client of its agreement, paid once it is received.
     *
     * @return array{kind: string, item_type: string, description: string, client_id: ?int, bill_to: ?string, property_id: ?int, issue_date: CarbonInterface, amount: float, isCharged: bool, isPaid: bool}
     */
    public function invoiceTerms(): array
    {
        $agreement = $this->agreement()->withoutGlobalScopes()->first();
        $number = $agreement?->contract_number ?? $agreement?->rental_number;

        return [
            'kind' => 'commission',
            'item_type' => 'commission',
            'description' => ($this->rate !== null ? 'Commission ('.(float) $this->rate.'% of the rent)' : 'Commission').($number ? " · {$number}" : ''),
            'client_id' => $this->client_id,
            'bill_to' => null,
            'property_id' => $this->property_id,
            'issue_date' => $this->received_on ?? $this->created_at ?? today(),
            'amount' => (float) $this->amount,
            'isCharged' => $this->status !== 'cancelled',
            'isPaid' => $this->status === 'received',
        ];
    }
}
