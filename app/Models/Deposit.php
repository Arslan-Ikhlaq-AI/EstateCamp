<?php

namespace App\Models;

use App\Models\Concerns\ComesWithAgreement;
use App\Models\Concerns\HasDocumentNumber;
use App\Models\Concerns\HasOneInvoice;
use App\Models\Concerns\HasSettlements;
use Carbon\CarbonInterface;
use Database\Factories\DepositFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * The security deposit taken with a contract or a short-term rental. It is
 * the tenant's money held by the company, so it stays out of payments,
 * revenue and the reports. When the agreement ends it is given back
 * (with proof), kept in part for damage or other charges, or used for the
 * last rent, each a settlement. Only rent paid from it becomes revenue.
 */
#[Fillable([
    'amount',
    'notes',
])]
class Deposit extends Model
{
    /** @use HasFactory<DepositFactory> */
    use ComesWithAgreement, HasDocumentNumber, HasFactory, HasOneInvoice, HasSettlements;

    public const NUMBER_PREFIX = 'DP';

    public const NUMBER_COLUMN = 'deposit_number';

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'settled_amount' => 'decimal:2',
            'received_on' => 'date',
            'cheque_date' => 'date',
        ];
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
            'kind' => 'deposit',
            'item_type' => 'deposit',
            'description' => 'Security deposit'.($number ? " · {$number}" : ''),
            'client_id' => $this->client_id,
            'bill_to' => null,
            'property_id' => $this->property_id,
            'issue_date' => $this->received_on ?? $this->created_at ?? today(),
            'amount' => (float) $this->amount,
            'isCharged' => $this->status !== 'cancelled',
            'isPaid' => $this->status === 'received',
        ];
    }

    /**
     * The most of the deposit that can go to rent now: what is left of it,
     * capped by the rent its agreement still has to be paid. Zero when
     * nothing can.
     */
    public function rentItCanPay(): float
    {
        $agreement = $this->agreement;
        $limit = $agreement instanceof Contract || $agreement instanceof RoomRental ? $agreement->rentDepositCanPay() : 0.0;

        return round(max(0, $limit === null ? $this->remaining() : min($this->remaining(), $limit)), 2);
    }

    /**
     * Use `$amount` of the deposit for the agreement's last rent on `$on`:
     * a contract's last cheques are cancelled or lowered and a payment by
     * deposit settles their invoices; a short-term rental gets a rent
     * receipt by deposit.
     *
     * @throws ValidationException When the deposit is not held, is less than the amount, or there is not that much rent to pay.
     */
    public function useForRent(CarbonInterface $on, float $amount, ?string $notes = null, ?User $by = null): Settlement
    {
        return DB::transaction(function () use ($on, $amount, $notes, $by) {
            $this->ensureCanSettle($amount);

            $agreement = $this->agreement;

            if (! $agreement instanceof Contract && ! $agreement instanceof RoomRental) {
                throw ValidationException::withMessages(['amount' => 'This deposit has no contract or rental to pay rent on.']);
            }

            $links = $agreement->payRentFromDeposit($this, round($amount, 2), $on, $by);

            $settlement = $this->newSettlement([
                'type' => 'rent',
                'settled_on' => $on,
                'amount' => round($amount, 2),
                'notes' => filled($notes) ? trim($notes) : null,
            ], $by, $links);
            $this->recountSettled();

            return $settlement;
        });
    }

    /**
     * Taking back a deposit used for rent undoes the payment it became and
     * puts the cheques it stood in for back as they were.
     *
     * @throws ValidationException When those cheques have moved on since.
     */
    protected function reverseSettlement(Settlement $settlement): void
    {
        $agreement = $this->agreement;

        if ($settlement->type === 'rent' && ($agreement instanceof Contract || $agreement instanceof RoomRental)) {
            $agreement->undoRentFromDeposit($settlement);
        }
    }
}
