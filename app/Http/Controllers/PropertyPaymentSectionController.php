<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\FiltersByPeriod;
use App\Http\Controllers\Concerns\ReadsPropertyPayments;
use App\Http\Requests\BillingPaymentRequest;
use App\Models\MaintenanceJob;
use App\Models\OtherPayment;
use App\Models\Property;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * One kind of property payment on a page of its own, from the side menu:
 * the contract cheques, the short-term bank money, rent to collect and
 * cash, property income, the landlord and maintenance contract cheques,
 * bills paid through the bank, bills and cash, or expenses. Each property
 * the user looks after is a card with that section, worked on just as on
 * the property's own payments page, which reads it the same way
 * (ReadsPropertyPayments); only that section is read, so the page is quick.
 */
class PropertyPaymentSectionController extends Controller
{
    use FiltersByPeriod, ReadsPropertyPayments;

    /**
     * The pages, by the slug in their address, with the side of the money
     * they are on and, for the payments out, the section of the property
     * page whose permissions they follow.
     *
     * @var array<string, array{side: string, out?: string}>
     */
    public const SECTIONS = [
        'contract-cheques' => ['side' => 'in'],
        'short-term-bank' => ['side' => 'in'],
        'rent-and-cash' => ['side' => 'in'],
        'property-income' => ['side' => 'in'],
        'landlord-cheques' => ['side' => 'out', 'out' => 'agreements'],
        'bills-by-bank' => ['side' => 'out', 'out' => 'bank'],
        'bills-and-cash' => ['side' => 'out', 'out' => 'cash'],
        'expenses' => ['side' => 'out', 'out' => 'expenses'],
    ];

    /**
     * Show section `$section` for every property over the chosen period
     * (`?period=`, this month by default, as on a property's payments
     * page), or for one property (`?property=`). Properties with nothing in
     * the section are named at the end instead of shown as empty cards.
     */
    public function show(Request $request, string $section): Response
    {
        abort_unless(array_key_exists($section, self::SECTIONS), 404);

        $company = $this->currentCompany($request);
        $user = $request->user();
        $period = PropertyPaymentController::paymentsPeriod($this->periodFilter($request, 'this_month'), $this->resolvePeriod('this_month'));
        $from = CarbonImmutable::parse($period['from']);
        $to = CarbonImmutable::parse($period['to']);

        $properties = $company->properties()->orderBy('name')->get(['id', 'company_id', 'name', 'code', 'area', 'city']);
        $properties->each(fn (Property $property) => $property->setRelation('company', $company));
        $chosen = $properties->firstWhere('id', (int) $request->query('property'));

        [$withPayments, $quiet] = collect($chosen === null ? $properties : [$chosen])
            ->map(fn (Property $property) => [
                'property' => $property->only(['id', 'name', 'code', 'area', 'city']),
                ...$this->section($section, $property, $from, $to, $user),
            ])
            ->partition(fn (array $card) => $chosen !== null || ! self::isEmpty($card['lists']));

        return Inertia::render('PropertyPayments/Section', [
            'section' => $section,
            'side' => self::SECTIONS[$section]['side'],
            'period' => $period,
            'chosenProperty' => $chosen === null ? '' : (string) $chosen->id,
            'properties' => $properties->map(fn (Property $property) => $property->only(['id', 'name', 'code']))->values()->all(),
            'cards' => $withPayments->values()->all(),
            'quiet' => $quiet->pluck('property')->values()->all(),
            'totals' => self::addUp($withPayments->pluck('summary')->all()),
            'can' => $this->abilities($section, $user),
            'currency' => $company->default_currency,
            'chequeStatuses' => ChequeController::statusOptions(),
            'banks' => ChequeController::knownBanks($company),
            'collectionMethods' => BillingPaymentRequest::RENTAL_METHODS,
            'billPaymentMethods' => $user->outgoingMethods(MaintenanceJob::PAYMENT_METHODS),
            'otherPaymentMethods' => $user->outgoingMethods(OtherPayment::METHODS),
            'today' => $company->localNow()->toDateString(),
        ]);
    }

    /**
     * Every property's payments in detail for the chosen period (`?period=`,
     * this month by default), added up on top: for the money in, what was
     * expected, received and is still to receive from the contract cheques,
     * the short-term contracts and the property income; for the money out,
     * what was paid and is still to pay to landlords, maintenance
     * contractors, for electricity and water, maintenance bills, expenses
     * and (company-wide, with the permission) salaries. Then a box per
     * property opening its payments page. The figures are those of a
     * property's payments page; a camp boss sees no landlord rent.
     */
    public function overall(Request $request): Response
    {
        $company = $this->currentCompany($request);
        $user = $request->user();
        $withLandlord = ! $user->isCampBoss();
        $period = PropertyPaymentController::paymentsPeriod($this->periodFilter($request, 'this_month'), $this->resolvePeriod('this_month'));
        $from = CarbonImmutable::parse($period['from']);
        $to = CarbonImmutable::parse($period['to']);

        $cards = $company->properties()->orderBy('name')->get(['id', 'company_id', 'name', 'code', 'area', 'city', 'status'])
            ->map(function (Property $property) use ($company, $from, $to, $withLandlord): array {
                $property->setRelation('company', $company);

                return [
                    'property' => $property->only(['id', 'name', 'code', 'area', 'city', 'status']),
                    'figures' => $this->overallFigures($property, $from, $to, $withLandlord),
                ];
            });

        $totals = self::addUp($cards->pluck('figures')->all());

        if ($cards->isNotEmpty() && $user->can('salaries.view')) {
            $salaries = $company->salaryPayments()->whereBetween('period', [$from->startOfMonth()->toDateString(), $to->toDateString()]);
            $due = round((float) (clone $salaries)->sum('net_pay'), 2);
            $paid = round((float) (clone $salaries)->sum('amount_paid'), 2);
            $totals['out']['salaries'] = ['staff' => (clone $salaries)->count(), 'due' => $due, 'paid' => $paid, 'toPay' => round($due - $paid, 2)];
            $totals['out']['paid'] = round($totals['out']['paid'] + $paid, 2);
            $totals['out']['toPay'] = round($totals['out']['toPay'] + $due - $paid, 2);
            $totals['out']['estimated'] = round($totals['out']['estimated'] + $due, 2);
        }

        return Inertia::render('PropertyPayments/Overall', [
            'period' => $period,
            'cards' => $cards->values()->all(),
            'totals' => $totals,
            'withLandlord' => $withLandlord,
            'currency' => $company->default_currency,
        ]);
    }

    /**
     * One property's money for the period, in detail: in, what was
     * expected, received and is still to receive; out, what was paid and
     * is still to pay. Received and paid are the revenue and spending of
     * its payments page (periodTotals), so the two always agree.
     *
     * @return array{in: array<string, mixed>, out: array<string, mixed>}
     */
    private function overallFigures(Property $property, CarbonImmutable $from, CarbonImmutable $to, bool $withLandlord): array
    {
        $totals = $this->periodTotals($property, $from, $to, $withLandlord);
        $income = $totals['income'];
        $spent = $totals['expenses'];
        $cheques = $this->contractChequesSection($property, $from, $to)['summary'];
        $bank = $this->shortTermBankSection($property, $from, $to)['summary'];
        $cash = $this->unpaidCashSection($property, $from, $to);
        $incomes = $this->incomesSection($property, $from, $to)['summary'];
        $agreements = collect($this->agreementsSection($property, $from, $to, $withLandlord)['lists']['agreements']);
        $utilities = $this->utilitiesSection($property, $from, $to)['summary'];
        $bills = $this->outCashSection($property, $from, $to)['summary'];
        $expenses = $this->expensesSection($property, $from, $to)['summary'];
        $rentals = collect($cash['lists']['rentals']);

        $contractReceived = round($income['contractCheques'] + $income['chequesSettled'], 2);
        $shortTermReceived = round($income['rentalCheques'] + $income['transfers'] + $income['cash'], 2);
        $shortTermDue = round((float) $rentals->sum('statement.charged'), 2);
        $awaitingApproval = round($bank['notVerified']['amount'] + $bank['chequesWaiting']['amount'], 2);
        $toCollect = $cash['summary']['toCollect'];
        $toReceive = round($cheques['waiting']['amount'] + $toCollect + $awaitingApproval, 2);
        // Only for a company that counts its extra payments as revenue (see periodTotals).
        $extraIn = array_intersect_key($income, array_flip(['commissions', 'deposits', 'extraIncome']));
        $extraOut = isset($spent['extraPaidOut']) ? ['extraPaidOut' => $spent['extraPaidOut']] : [];
        $estimatedIn = round($cheques['expected']['amount'] + $shortTermDue + $incomes['received']['amount'] + array_sum($extraIn), 2);
        $agreementFigures = fn (string $kind) => [
            'count' => $agreements->where('kind', $kind)->count(),
            'paid' => round((float) $agreements->where('kind', $kind)->sum('paidInPeriod'), 2),
            'toPay' => round((float) $agreements->where('kind', $kind)->sum('due'), 2),
        ];

        $out = [
            ...($withLandlord ? ['landlord' => $agreementFigures('head_lease')] : []),
            'contractors' => $agreementFigures('maintenance_contract'),
            'utilities' => ['paid' => $spent['utilities'], 'count' => $utilities['paid']['count'], 'metersToBill' => $utilities['toPay']],
            'maintenance' => ['paid' => $spent['bills'], 'toPay' => $bills['toPay'], 'toCost' => $bills['toCost']],
            'expenses' => ['paid' => $spent['others'], 'count' => $expenses['paid']['count'], 'toPay' => $expenses['toPay']],
            ...$extraOut,
            'paid' => $spent['total'],
            'toPay' => $totals['toPay'],
            'estimated' => round($spent['total'] + $totals['toPay'], 2),
        ];

        return [
            'in' => [
                'contractCheques' => [
                    'expected' => $cheques['expected'],
                    'received' => ['count' => $cheques['received']['count'], 'amount' => $contractReceived],
                    'waiting' => $cheques['waiting'],
                    'failed' => $cheques['failed'],
                ],
                'shortTerm' => [
                    'contracts' => $rentals->count(),
                    'owing' => $cash['summary']['owing'],
                    'due' => $shortTermDue,
                    'received' => $shortTermReceived,
                    'cash' => $income['cash'],
                    'transfers' => $income['transfers'],
                    'cheques' => $income['rentalCheques'],
                    'awaitingApproval' => $awaitingApproval,
                    'toCollect' => $toCollect,
                ],
                'propertyIncome' => $incomes['received'],
                ...$extraIn,
                'estimated' => $estimatedIn,
                'received' => $income['total'],
                'toReceive' => $toReceive,
            ],
            'out' => $out,
        ];
    }

    /**
     * Section `$section` of one property: its lists and figures, and for
     * rent and cash, what an admin settles in a cash handover.
     *
     * @return array<string, mixed>
     */
    private function section(string $section, Property $property, CarbonImmutable $from, CarbonImmutable $to, User $user): array
    {
        return match ($section) {
            'contract-cheques' => $this->contractChequesSection($property, $from, $to),
            'short-term-bank' => $this->shortTermBankSection($property, $from, $to),
            'rent-and-cash' => [
                ...$this->unpaidCashSection($property, $from, $to),
                'handover' => $user->can('property_payments.confirm_cash') ? $this->handoverItems($property, $from, $to) : null,
            ],
            'property-income' => $this->incomesSection($property, $from, $to),
            // Landlords' head lease cheques are for super admins only.
            'landlord-cheques' => $this->agreementsSection($property, $from, $to, $user->hasFullAccess()),
            'bills-by-bank' => $this->outBankSection($property, $from, $to),
            'bills-and-cash' => $this->outCashSection($property, $from, $to),
            'expenses' => $this->expensesSection($property, $from, $to),
        };
    }

    /**
     * What the user may do on the page, as on a property's payments page.
     *
     * @return array<string, bool>
     */
    private function abilities(string $section, User $user): array
    {
        $outPage = isset(self::SECTIONS[$section]['out']) ? PropertyPaymentController::OUT_SECTIONS[self::SECTIONS[$section]['out']] : null;

        return [
            'confirmCash' => $user->can('property_payments.confirm_cash'),
            'verifyBank' => $user->can('property_payments.short_term_bank'),
            'workUnpaidCash' => $user->can('property_payments.unpaid_cash'),
            'manageContractCheques' => $user->can('property_payments.contract_cheques'),
            'seeLandlordCheques' => $user->hasFullAccess(),
            'editOut' => $outPage !== null && $user->can("{$outPage}.edit"),
        ];
    }

    /**
     * Whether a property has nothing in the section: no rows, and no
     * short-term rental owing rent.
     *
     * @param  array<string, list<array<string, mixed>>>  $lists
     */
    private static function isEmpty(array $lists): bool
    {
        return collect($lists)->every(fn (array $rows, string $list) => $list === 'rentals'
            ? collect($rows)->where('statement.toPay', '>', 0)->isEmpty()
            : $rows === []);
    }

    /**
     * The properties' figures added up, figure by figure.
     *
     * @param  list<array<string, mixed>>  $summaries
     * @return array<string, mixed>
     */
    private static function addUp(array $summaries): array
    {
        $total = [];

        foreach ($summaries as $summary) {
            foreach ($summary as $key => $value) {
                $total[$key] = is_array($value)
                    ? self::addUp([$total[$key] ?? [], $value])
                    : (is_float($value) ? round(($total[$key] ?? 0) + $value, 2) : ($total[$key] ?? 0) + $value);
            }
        }

        return $total;
    }
}
