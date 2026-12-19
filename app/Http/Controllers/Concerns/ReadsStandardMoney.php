<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Company;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * A company's money by month on the standard basis: what is agreed, such as
 * clients' and landlords' rent, divided evenly over the months it is for
 * however it is paid (see SpreadsAgreements), and everything else, such as
 * bills and salaries, in the month it was paid. The standard report and the
 * analyze page both read it, so they agree.
 */
trait ReadsStandardMoney
{
    use ReadsIncomeStatement, SpreadsAgreements;

    /**
     * The ledger's kinds of money paid on an agreement, which count by the
     * month and not when they move. A short-term tenant's other charges are
     * not rent, so they count when they are paid.
     */
    private const SPREAD = ['client_payment', 'rental_payment', 'landlord_rent', 'maintenance_contract'];

    /**
     * Everything that counts in `$months` (`Y-m`, oldest first): each agreement's part
     * of each month at each property, and the money that moved. `standard`
     * is what counts here and `moved` what was received or paid,
     * so they differ only on agreements.
     *
     * @param  list<string>  $months
     * @return Collection<int, array<string, mixed>>
     */
    protected function standardMoney(Company $company, bool $withSalaries, ?int $propertyId, array $months): Collection
    {
        $from = CarbonImmutable::parse("{$months[0]}-01");
        $to = CarbonImmutable::parse(end($months).'-01')->endOfMonth()->startOfDay();

        $moved = $this->wherePeriod($this->statementLedger($company, $withSalaries, $propertyId), 'date', ['from' => $from->toDateString(), 'to' => $to->toDateString()])
            ->groupBy('date', 'category', 'type', 'direction', 'property_id')
            ->selectRaw('date, category, type, direction, property_id, count(*) as aggregate, sum(amount) as total')
            ->get()
            ->map(function (object $row) {
                $isSpread = in_array($row->category, self::SPREAD, true) && $row->type === null;

                return [
                    'agreement' => null,
                    'month' => substr((string) $row->date, 0, 7),
                    'category' => $row->category,
                    'type' => $row->type,
                    'direction' => $row->direction,
                    'propertyId' => $row->property_id === null ? null : (int) $row->property_id,
                    'count' => $isSpread ? 0 : (int) $row->aggregate,
                    'standard' => $isSpread ? 0.0 : (float) $row->total,
                    'moved' => (float) $row->total,
                ];
            });

        return $this->agreementEntries($company, $propertyId, $from, $to)->concat($moved);
    }

    /**
     * @return Collection<int, array<string, mixed>>
     */
    protected function agreementEntries(Company $company, ?int $propertyId, CarbonImmutable $from, CarbonImmutable $to): Collection
    {
        return $this->standardAgreements($company, $from, $to, $propertyId)
            ->flatMap(fn (array $agreement) => collect($agreement['parts'])->flatMap(fn (array $months, int $propertyId) => collect($months)->map(fn (float $amount, string $month) => [
                'agreement' => $agreement,
                'month' => $month,
                'category' => $agreement['category'],
                'type' => null,
                'direction' => in_array($agreement['category'], self::CASH_CATEGORIES['in'], true) ? 'in' : 'out',
                'propertyId' => $propertyId,
                'count' => 0,
                'standard' => $amount,
                'moved' => 0.0,
            ])->values())->values())
            ->filter(fn (array $entry) => $entry['standard'] > 0)
            ->values();
    }
}
