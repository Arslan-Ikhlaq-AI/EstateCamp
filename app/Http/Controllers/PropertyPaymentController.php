<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\FiltersByPeriod;
use App\Http\Controllers\Concerns\ReadsPropertyPayments;
use App\Http\Requests\BillingPaymentRequest;
use App\Models\MaintenanceJob;
use App\Models\OtherPayment;
use App\Models\Property;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * A property's payments over a period, both ways.
 *
 * Money in, in three parts, each with its own figures: the cheques of the
 * contracts renting here, which an admin follows until they are cashed;
 * what short-term rentals paid into the bank, for an admin to check:
 * every short-term cheque, submitted as it is taken, to approve or bounce, and transfers,
 * which count only once an admin finds them in the account (or are sent
 * back to the camp boss); and what they still owe, paid in cash, by
 * transfer or by cheque. Then the property's other income that counts as revenue, such
 * as parking or laundry. Cash is collected on site by the camp boss and
 * handed over to the company, confirmed by an admin. Extra payments are
 * kept out of here.
 *
 * Money out, the same way round: the cheques the company pays under the
 * landlord's head lease and the maintenance contracts (drainage, fire
 * safety and the rest); the maintenance bills paid by cheque or bank
 * transfer; and those still to pay or paid in cash. Then the property's
 * expenses, such as electricity and water, mirroring its income. Cash paid
 * out at the property is paid by the camp boss out of the cash collected,
 * so it comes off what is handed over.
 *
 * Under both, the period in short: what it was expected to bring in and
 * take out, the camp boss's cash, and what came in, went out and was left over. Each section is read as the side menu's
 * payments pages read it (ReadsPropertyPayments), so they agree.
 */
class PropertyPaymentController extends Controller
{
    use FiltersByPeriod, ReadsPropertyPayments;

    /**
     * The payments out sections, each with its permission page (see config/permissions.php).
     *
     * @var array<string, string>
     */
    public const OUT_SECTIONS = [
        'agreements' => 'out_contract_cheques',
        'utilities' => 'out_utilities',
        'bank' => 'out_bank',
        'cash' => 'out_cash',
        'expenses' => 'out_expenses',
    ];

    /**
     * Show the payments for the chosen period (`?period=`, this month by
     * default; any month or range of days, past or future). Cheques dated
     * in it are listed, and so are earlier ones still to deal with, as an
     * unpaid bill is brought forward, and any cashed in it whatever their
     * date. A cheque's money counts in the period it was cashed, as on the
     * payments overview. Cash from before it still with the
     * camp boss stays listed until an admin confirms receiving it, and so
     * do bills from before it the camp boss paid in cash. Unpaid
     * maintenance bills stay listed until they are paid, and so do expenses
     * still to pay; property income taken in cash before it stays listed
     * until handed over. `?tab=out` opens on the payments out.
     */
    public function show(Request $request, Property $property): Response
    {
        $this->ensureSameCompany($request, $property);

        $period = self::paymentsPeriod($this->periodFilter($request, 'this_month'), $this->resolvePeriod('this_month'));
        $from = CarbonImmutable::parse($period['from']);
        $to = CarbonImmutable::parse($period['to']);

        $property->load(['company:id,default_currency,timezone,extra_payments_in_revenue', 'propertyType:id,name,slug']);
        $user = $request->user();
        $cheques = $this->contractChequesSection($property, $from, $to);
        $bank = $this->shortTermBankSection($property, $from, $to);
        $cash = $this->unpaidCashSection($property, $from, $to);
        $incomes = $this->incomesSection($property, $from, $to);
        // Landlords' head lease cheques are for super admins only; the money still counts in the totals.
        $seesLandlords = $user->hasFullAccess();
        $agreements = $this->agreementsSection($property, $from, $to, $seesLandlords);
        $utilities = $this->utilitiesSection($property, $from, $to);
        $outBank = $this->outBankSection($property, $from, $to);
        $outCash = $this->outCashSection($property, $from, $to);
        $expenses = $this->expensesSection($property, $from, $to);
        // Each payments out section has its own view and edit permission; one the user may not view is left out.
        $outAccess = collect(self::OUT_SECTIONS)->mapWithKeys(fn (string $page, string $section) => [$section => [
            'view' => $user->can("{$page}.view"),
            'edit' => $user->can("{$page}.edit"),
        ]])->all();
        $shown = fn (string $section, array $rows): array => $outAccess[$section]['view'] ? $rows : [];

        return Inertia::render('Properties/Payments', [
            'currency' => $property->company->default_currency,
            'property' => [
                'id' => $property->id,
                'name' => $property->name,
                'code' => $property->code,
                'type' => $property->propertyType?->name,
                'typeSlug' => $property->propertyType?->slug,
                'area' => $property->area,
                'city' => $property->city,
            ],
            'period' => $period,
            'tab' => $request->query('tab') === 'out' ? 'out' : 'in',
            'incoming' => [...$cheques['lists'], ...$bank['lists'], ...$cash['lists'], ...$incomes['lists']],
            'outgoing' => [
                'agreements' => $shown('agreements', $agreements['lists']['agreements']),
                'bankBills' => $shown('bank', $outBank['lists']['bankBills']),
                'billsToPay' => $shown('cash', $outCash['lists']['billsToPay']),
                'cashBills' => $shown('cash', $outCash['lists']['cashBills']),
                'expenses' => $shown('expenses', $expenses['lists']['expenses']),
                'meters' => $shown('utilities', $utilities['lists']['meters']),
                'hasMeters' => $property->utilityMeters()->exists(),
                'utilityBills' => $shown('utilities', $utilities['lists']['utilityBills']),
            ],
            'summary' => [
                'cheques' => $cheques['summary'],
                'bank' => $bank['summary'],
                'cash' => $cash['summary'],
                'incomes' => $incomes['summary'],
                'agreements' => $agreements['summary'],
                'outBank' => $outBank['summary'],
                'outCash' => $outCash['summary'],
                'utilities' => $utilities['summary'],
                'propertyExpenses' => $expenses['summary'],
                // A camp boss sees none of the landlord's side: no rent in the totals and no profit.
                ...$this->periodTotals($property, $from, $to, withLandlord: ! $user->isCampBoss()),
                'estimates' => $this->periodEstimates($property, $from, $to, withLandlord: ! $user->isCampBoss()),
            ],
            'can' => [
                'confirmCash' => $user->can('property_payments.confirm_cash'),
                'verifyBank' => $user->can('property_payments.short_term_bank'),
                'workUnpaidCash' => $user->can('property_payments.unpaid_cash'),
                'manageContractCheques' => $user->can('property_payments.contract_cheques'),
                'seeLandlordCheques' => $seesLandlords,
                'out' => $outAccess,
            ],
            'chequeStatuses' => ChequeController::statusOptions(),
            'banks' => ChequeController::knownBanks($property->company),
            'collectionMethods' => BillingPaymentRequest::RENTAL_METHODS,
            'billPaymentMethods' => $user->outgoingMethods(MaintenanceJob::PAYMENT_METHODS),
            'otherPaymentMethods' => $user->outgoingMethods(OtherPayment::METHODS),
            'today' => $property->company->localNow()->toDateString(),
        ]);
    }

    /**
     * The period a payments page shows: the one chosen, or this month
     * rather than all time, which a payments page does not offer.
     *
     * @param  array<string, mixed>  $period  from periodFilter()
     * @param  array<string, mixed>  $thisMonth  from resolvePeriod('this_month')
     * @return array<string, mixed>
     */
    public static function paymentsPeriod(array $period, array $thisMonth): array
    {
        return $period['kind'] === 'all' ? [...$thisMonth, 'value' => '', 'default' => 'this_month'] : $period;
    }
}
