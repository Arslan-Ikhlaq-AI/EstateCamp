<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Cheque;
use App\Models\Commission;
use App\Models\Company;
use App\Models\Contract;
use App\Models\ContractDocument;
use App\Models\Deposit;
use App\Models\ExtraIncome;
use App\Models\HeadLease;
use App\Models\Invoice;
use App\Models\MaintenanceContract;
use App\Models\MaintenanceJob;
use App\Models\MaintenanceVisit;
use App\Models\Occupant;
use App\Models\OtherPayment;
use App\Models\Payment;
use App\Models\Property;
use App\Models\PropertyDocument;
use App\Models\PropertyIncome;
use App\Models\Quotation;
use App\Models\QuotationSend;
use App\Models\RentalPayment;
use App\Models\RoomRental;
use App\Models\SalaryPayment;
use App\Models\SalaryPayout;
use App\Models\Settlement;
use App\Models\StaffAttendance;
use App\Models\StaffLeave;
use App\Models\StaffMember;
use App\Models\VatEntry;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Lang;
use Illuminate\Support\Str;

/**
 * Everything a company recorded in one month, as the sheets of the month's
 * workbooks and the receipts, photos and documents that go with them. A
 * record belongs to the month when its money moved, it was dated, or it was
 * in force on any of its days. Only what the signed-in user may see is in.
 *
 * Money is read from the same ledger as the reports, so the summary agrees
 * with them. The words come from resources/lang/{en,ar}/month_download.php.
 */
trait CollectsMonthRecords
{
    use FiltersByPeriod, ReadsAgreements, ReadsCashFlow, ReadsUnitOccupancy, ReadsVat;

    /**
     * Names by id, removed records included: they were there in the month.
     *
     * @var array{property: Collection<int, string>, client: Collection<int, string>, landlord: Collection<int, string>, staff: Collection<int, string>}
     */
    private array $names;

    /**
     * The files of the records collected so far: the folder and name they
     * get in the download, and where they are kept.
     *
     * @var list<array{folder: string, name: string, disk: string, path: string}>
     */
    private array $monthFiles = [];

    private string $monthLocale = 'en';

    /**
     * The month's workbooks but the summary, in the order of their files,
     * each with its sheets. One the user may see nothing of is left out.
     *
     * @param  array{from: string, to: string}  $period
     * @return array<string, array<string, array{columns: array<string, string>, rows: Collection<int, list<mixed>>}>>
     */
    protected function monthWorkbooks(Company $company, array $period): array
    {
        $this->names = [
            'property' => $company->properties()->withTrashed()->pluck('name', 'id'),
            'client' => $company->clients()->withTrashed()->pluck('name', 'id'),
            'landlord' => $company->landlords()->withTrashed()->pluck('name', 'id'),
            'staff' => $company->staffMembers()->withTrashed()->pluck('full_name', 'id'),
        ];

        $sheet = fn (string $permission, callable $collect) => Gate::allows($permission) ? $collect($company, $period) : null;

        return collect([
            'payments' => [
                'all_payments' => $sheet('payments_overview.view', $this->ledgerSheet(...)),
                'client_payments' => $sheet('payments_received.view', $this->clientPaymentsSheet(...)),
                'short_term_rent' => $sheet('rent_collections.view', $this->shortTermRentSheet(...)),
                'property_income' => $sheet('property_income.view', $this->propertyIncomeSheet(...)),
                'invoices' => $sheet('invoices.view', $this->invoicesSheet(...)),
            ],
            'expenses' => [
                'all_expenses' => $sheet('payments_overview.view', fn () => $this->ledgerSheet($company, $period, 'out')),
                'property_expenses' => $sheet('other_payments.view', $this->propertyExpensesSheet(...)),
                'maintenance_bills' => $sheet('maintenance_bills.view', $this->maintenanceBillsSheet(...)),
            ],
            'cheques' => [
                'cheques_received' => $sheet('cheques.view', fn () => $this->chequesSheet($company, $period, 'received')),
                'cheques_issued' => $sheet('cheques.view', fn () => $this->chequesSheet($company, $period, 'issued')),
            ],
            'occupancy' => [
                'units' => $sheet('report_occupancy.view', $this->unitsSheet(...)),
                'occupants' => $sheet('occupants.view', $this->occupantsSheet(...)),
            ],
            'contracts' => [
                'client_contracts' => $sheet('contracts.view', fn () => $this->agreementsSheet($company, $period, 'contract')),
                'short_term_rentals' => $sheet('rentals.view', fn () => $this->agreementsSheet($company, $period, 'short_term')),
                'landlord_contracts' => $sheet('head_leases.view', fn () => $this->agreementsSheet($company, $period, 'head_lease')),
                'maintenance_contracts' => $sheet('report_contracts.view', fn () => $this->agreementsSheet($company, $period, 'maintenance')),
            ],
            'maintenance' => [
                'jobs' => $sheet('maintenance.view', $this->jobsSheet(...)),
                'visits' => $sheet('amc_visits.view', $this->visitsSheet(...)),
            ],
            'staff' => [
                'staff_list' => $sheet('staff.view', $this->staffSheet(...)),
                'salaries' => $sheet('salaries.view', $this->salariesSheet(...)),
                'salary_payouts' => $sheet('salaries.view', $this->salaryPayoutsSheet(...)),
                'attendance' => $sheet('attendance.view', $this->attendanceSheet(...)),
                'leave' => $sheet('leave.view', $this->leaveSheet(...)),
            ],
            'extra_payments' => [
                'commissions' => $sheet('commissions.view', fn () => $this->extraMoneySheet($company, $period, Commission::class)),
                'deposits' => $sheet('deposits.view', fn () => $this->extraMoneySheet($company, $period, Deposit::class)),
                'extra_income' => $sheet('extra_income.view', $this->extraIncomeSheet(...)),
                'settlements' => $sheet('extra_payments_overview.view', $this->settlementsSheet(...)),
            ],
            'vat' => ['vat' => $sheet('vat.view', $this->vatSheet(...))],
            'documents' => [
                'quotations' => $sheet('quotations.view', $this->quotationsSheet(...)),
                'property_documents' => $sheet('properties.view', $this->propertyDocumentsSheet(...)),
                'contract_documents' => $sheet('contracts.view', $this->contractDocumentsSheet(...)),
            ],
        ])->map(fn (array $sheets) => array_filter($sheets))->filter()->all();
    }

    /**
     * The month at a glance: money in and out by kind and method, how full
     * the units were, contracts, cheques and maintenance; and each property
     * side by side.
     *
     * @param  array{from: string, to: string}  $period
     * @return array<string, array{columns: array<string, string>, rows: Collection<int, list<mixed>>}>
     */
    protected function monthSummary(Company $company, array $period): array
    {
        $withSalaries = Gate::allows('salaries.view');
        $countsExtra = $company->countsExtraPaymentsAsRevenue();
        $categories = $this->cashCategories($withSalaries, $countsExtra);
        $ledger = fn () => $this->wherePeriod($this->cashLedger($company, $withSalaries), 'date', $period);
        $cash = collect($this->cashTotals($ledger(), $categories));
        $incoming = [...self::CASH_CATEGORIES['in'], ...self::EXTRA_CASH_CATEGORIES['in']];
        [$in, $out] = $cash->partition(fn (array $total, string $category) => in_array($category, $incoming, true));
        $lines = fn (Collection $totals) => $totals->map(fn (array $total, string $category) => [$this->word('categories', $category), $total['count'], $total['amount']])->values();
        $total = fn (string $key, Collection $totals) => [$this->word('summary', $key), $totals->sum('count'), round($totals->sum('amount'), 2)];
        $methods = $ledger()->groupBy('method')
            ->selectRaw("method, sum(case when direction = 'in' then amount else 0 end) as money_in, sum(case when direction = 'out' then amount else 0 end) as money_out")
            ->get();

        $units = $this->unitsOver($company, $this->occupancyDays($period));
        $occupancy = $this->occupancyTotals($units);
        $agreements = $this->agreementRows($company)->where('state', '!=', 'draft');
        $cheques = fn (string $direction, string $status, string $column) => $this->wherePeriod($company->cheques()->where('direction', $direction)->where('status', $status), $column, $period);
        $counted = fn (string $key, Builder $query) => [$this->word('summary', $key), (clone $query)->count(), round((float) (clone $query)->sum('amount'), 2)];
        $extra = fn (string $model) => $this->wherePeriod($model::query()->where('company_id', $company->id)->where('status', 'received'), 'received_on', $period);

        $rows = collect([
            [$this->word('summary', 'received')],
            ...$lines($in),
            $total('total_received', $in),
            [$this->word('summary', 'paid_out')],
            ...$lines($out),
            $total('total_paid_out', $out),
            [$this->word('summary', 'profit')],
            [$this->word('summary', 'left'), null, round($in->sum('amount') - $out->sum('amount'), 2)],
            ...($withSalaries ? [] : [[$this->word('summary', 'no_salaries'), null, null]]),
            [$this->word('summary', 'by_method')],
            ...$methods->flatMap(fn (object $method) => collect(['money_in', 'money_out'])
                ->filter(fn (string $way) => (float) $method->{$way} > 0)
                ->map(fn (string $way) => [$this->word('summary', $way).' - '.($this->word('methods', $method->method) ?? $this->word('summary', 'no_method')), null, round((float) $method->{$way}, 2)])),
            ...($countsExtra ? [] : [
                [$this->word('summary', 'extra_apart')],
                $counted('commissions', $extra(Commission::class)),
                $counted('deposits', $extra(Deposit::class)),
                $counted('extra_income', $extra(ExtraIncome::class)),
                $counted('settled', $this->wherePeriod(Settlement::query()->where('company_id', $company->id)->where('type', 'paid'), 'settled_on', $period)),
            ]),
            [$this->word('summary', 'occupancy')],
            [$this->word('summary', 'units'), $occupancy['total'], null],
            [$this->word('summary', 'occupied'), $occupancy['occupied'], $occupancy['rent']],
            [$this->word('summary', 'empty'), $occupancy['available'], $occupancy['lostRent']],
            [$this->word('summary', 'occupancy_rate'), $occupancy['occupancyRate'], null],
            [$this->word('summary', 'people'), $occupancy['people'], null],
            [$this->word('summary', 'contracts')],
            ...collect(array_keys(self::AGREEMENT_KINDS))->flatMap(fn (string $kind) => collect(['running', 'started', 'ended'])
                ->map(fn (string $dates) => [$this->word('agreement_kinds', $kind).' - '.$this->word('summary', "contracts_{$dates}"), $this->agreementsIn($agreements->where('kind', $kind), $period, $dates)->count(), null])),
            [$this->word('summary', 'cheques')],
            $counted('cheques_cleared', $cheques('received', 'cleared', 'cleared_on')->getQuery()),
            $counted('cheques_paid', $cheques('issued', 'cleared', 'cleared_on')->getQuery()),
            $counted('cheques_bounced', $cheques('received', 'bounced', 'bounced_on')->getQuery()),
            [$this->word('summary', 'maintenance')],
            [$this->word('summary', 'jobs_reported'), $this->wherePeriod($company->maintenanceJobs(), 'reported_on', $period)->count(), null],
            [$this->word('summary', 'jobs_finished'), $this->wherePeriod($company->maintenanceJobs()->inStage('completed'), 'completed_on', $period)->count(), null],
        ]);

        return [
            'summary' => ['columns' => ['item' => 'text', 'number' => 'count', 'amount' => 'amount'], 'rows' => $rows],
            'by_property' => $this->propertiesSheet($ledger, $company, $units),
        ];
    }

    /**
     * Each property's units and money. What belongs to none, such as head
     * office salaries, has a row of its own, so the rows add up to the company.
     *
     * @param  callable(): \Illuminate\Database\Query\Builder  $ledger
     * @param  Collection<int, array<string, mixed>>  $units
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function propertiesSheet(callable $ledger, Company $company, Collection $units): array
    {
        $totals = $ledger()->groupBy('direction')->selectRaw('direction, sum(amount) as total')->pluck('total', 'direction');
        $money = $ledger()
            ->whereNot('category', 'client_payment')
            ->whereNotNull('property_id')
            ->groupBy('property_id', 'direction')
            ->selectRaw('property_id, direction, sum(amount) as total')
            ->get();
        // A client payment can be for several properties, so each gets its part.
        $clientPayments = DB::query()
            ->fromSub($this->clientPaymentParts($company), 'parts')
            ->whereIn('payment_id', $ledger()->where('category', 'client_payment')->select('record_id'))
            ->groupBy('property_id')
            ->selectRaw('property_id, sum(amount) as total')
            ->pluck('total', 'property_id');
        $current = $company->properties()->pluck('id');

        $rows = $this->names['property']
            ->map(function (string $name, int $id) use ($money, $clientPayments, $units) {
                $moved = $money->where('property_id', $id)->pluck('total', 'direction');
                $occupancy = $this->occupancyTotals($units->where('propertyId', $id));
                $in = round((float) ($moved['in'] ?? 0) + (float) ($clientPayments[$id] ?? 0), 2);
                $out = round((float) ($moved['out'] ?? 0), 2);

                return [$name, $occupancy['total'], $occupancy['occupied'], $occupancy['available'], $occupancy['occupancyRate'], $in, $out, round($in - $out, 2)];
            })
            // A property removed since is listed only for the money it moved.
            ->filter(fn (array $row, int $id) => $current->contains($id) || $row[5] != 0 || $row[6] != 0)
            ->sortBy(fn (array $row) => mb_strtolower($row[0]))
            ->values();

        $elsewhere = [round((float) ($totals['in'] ?? 0) - $rows->sum(5), 2), round((float) ($totals['out'] ?? 0) - $rows->sum(6), 2)];

        // Less than a fils a property is rounding, not money.
        if (abs($elsewhere[0]) + abs($elsewhere[1]) > 0.01 * max(1, $rows->count())) {
            $rows->push([$this->word('summary', 'no_property'), null, null, null, null, ...$elsewhere, round($elsewhere[0] - $elsewhere[1], 2)]);
        }

        return [
            'columns' => ['property' => 'text', 'units' => 'count', 'occupied' => 'count', 'empty' => 'count', 'occupancy_rate' => 'count', 'money_in' => 'total', 'money_out' => 'total', 'left' => 'total'],
            'rows' => $rows,
        ];
    }

    /**
     * Every movement of money as the payments reports count it, or only
     * those in `$direction`.
     *
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function ledgerSheet(Company $company, array $period, ?string $direction = null): array
    {
        $movements = $this->wherePeriod($this->cashLedger($company, Gate::allows('salaries.view')), 'date', $period)
            ->when($direction !== null, fn ($query) => $query->where('direction', $direction))
            ->orderBy('date')
            ->orderBy('category')
            ->orderBy('record_id')
            ->get();
        $paidFor = $this->propertiesPaidFor($company, $movements->where('category', 'client_payment')->pluck('record_id'));
        $start = ['date' => 'date', 'kind' => 'text', 'name' => 'text', 'number' => 'text', 'details' => 'text', 'property' => 'text', 'paid_by' => 'text'];

        return [
            'columns' => $direction === null ? [...$start, 'money_in' => 'total', 'money_out' => 'total'] : [...$start, 'amount' => 'total'],
            'rows' => $movements->map(function (object $row) use ($paidFor, $direction) {
                $amount = round((float) $row->amount, 2);

                return [
                    $row->date, $this->word('category', $row->category), $row->party, $row->number, $row->detail,
                    $row->category === 'client_payment' ? $paidFor->get($row->record_id) : $this->names['property']->get($row->property_id),
                    $this->word('methods', $row->method),
                    ...($direction === null ? [$row->direction === 'in' ? $amount : null, $row->direction === 'out' ? $amount : null] : [$amount]),
                ];
            }),
        ];
    }

    /**
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function clientPaymentsSheet(Company $company, array $period): array
    {
        $payments = $this->wherePeriod($company->payments(), 'received_on', $period)
            ->with('contract:id,contract_number')
            ->orderBy('received_on')
            ->orderBy('id')
            ->get();
        $paidFor = $this->propertiesPaidFor($company, $payments->pluck('id'));

        return [
            'columns' => ['date' => 'date', 'number' => 'text', 'client' => 'text', 'contract' => 'text', 'property' => 'text', 'paid_by' => 'text', 'reference' => 'text', 'cheque_number' => 'text', 'bank' => 'text', 'status' => 'text', 'notes' => 'text', 'amount' => 'amount'],
            'rows' => $payments->map(fn (Payment $payment) => [
                $payment->received_on->toDateString(), $payment->payment_number, $this->names['client']->get($payment->client_id), $payment->contract?->contract_number,
                $paidFor->get($payment->id), $this->word('methods', $payment->method), $payment->reference, $payment->cheque_number, $payment->bank_name,
                $this->word('payment_statuses', $payment->status), $payment->notes, (float) $payment->amount,
            ]),
        ];
    }

    /**
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function shortTermRentSheet(Company $company, array $period): array
    {
        $receipts = $this->wherePeriod($company->rentalPayments(), 'paid_on', $period)->with('rental')->orderBy('paid_on')->orderBy('id')->get();

        return [
            'columns' => ['date' => 'date', 'number' => 'text', 'client' => 'text', 'contract' => 'text', 'property' => 'text', 'from' => 'date', 'until' => 'date', 'paid_by' => 'text', 'reference' => 'text', 'status' => 'text', 'notes' => 'text', 'amount' => 'amount'],
            'rows' => $receipts->map(function (RentalPayment $receipt) {
                $this->keepFile('receipts', $receipt->proof_image_path, $receipt->receipt_number);

                return [
                    $receipt->paid_on->toDateString(), $receipt->receipt_number, $this->names['client']->get($receipt->rental?->client_id), $receipt->rental?->rental_number,
                    $this->names['property']->get($receipt->rental?->property_id), $receipt->period_start?->toDateString(), $receipt->period_end?->toDateString(),
                    $this->word('methods', $receipt->method), $receipt->reference,
                    $this->word('payment_statuses', $receipt->awaitsVerification() ? 'to_check' : $receipt->status), $receipt->notes, (float) $receipt->amount,
                ];
            }),
        ];
    }

    /**
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function propertyIncomeSheet(Company $company, array $period): array
    {
        return [
            'columns' => ['date' => 'date', 'number' => 'text', 'kind' => 'text', 'details' => 'text', 'received_from' => 'text', 'property' => 'text', 'paid_by' => 'text', 'reference' => 'text', 'status' => 'text', 'notes' => 'text', 'amount' => 'amount'],
            'rows' => $this->wherePeriod(PropertyIncome::query()->where('company_id', $company->id), 'received_on', $period)->orderBy('received_on')->orderBy('id')->get()
                ->map(function (PropertyIncome $income) {
                    $this->keepFile('receipts', $income->receipt_path, $income->income_number, PropertyIncome::RECEIPT_DISK);

                    return [
                        $income->received_on->toDateString(), $income->income_number, $this->word('income_types', $income->type), $income->title, $income->received_from,
                        $this->names['property']->get($income->property_id), $this->word('methods', $income->method), $income->reference,
                        $this->word('payment_statuses', $income->status), $income->notes, (float) $income->amount,
                    ];
                }),
        ];
    }

    /**
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function invoicesSheet(Company $company, array $period): array
    {
        return [
            'columns' => ['date' => 'date', 'due_on' => 'date', 'number' => 'text', 'kind' => 'text', 'client' => 'text', 'property' => 'text', 'from' => 'date', 'until' => 'date', 'status' => 'text', 'vat' => 'amount', 'amount' => 'amount', 'paid' => 'amount', 'left_to_pay' => 'amount'],
            'rows' => $this->wherePeriod($company->invoices(), 'issue_date', $period)->orderBy('issue_date')->orderBy('id')->get()
                ->map(fn (Invoice $invoice) => [
                    $invoice->issue_date->toDateString(), $invoice->due_date?->toDateString(), $invoice->invoice_number, $this->word('invoice_kinds', $invoice->kind),
                    $this->names['client']->get($invoice->client_id) ?? $invoice->bill_to, $this->names['property']->get($invoice->property_id),
                    $invoice->period_start?->toDateString(), $invoice->period_end?->toDateString(), $this->word('invoice_statuses', $invoice->status),
                    (float) $invoice->vat_amount, (float) $invoice->total, (float) $invoice->amount_paid, $invoice->status === 'void' ? 0.0 : $invoice->balance(),
                ]),
        ];
    }

    /**
     * Expenses dated in the month, electricity and water with their meters,
     * and the meters' bills for the month paid on another day.
     *
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function propertyExpensesSheet(Company $company, array $period): array
    {
        $expenses = OtherPayment::query()
            ->where('company_id', $company->id)
            ->where(fn (Builder $query) => $query
                ->where(fn (Builder $query) => $this->wherePeriod($query, 'payment_date', $period))
                ->orWhere(fn (Builder $query) => $this->wherePeriod($query, 'billing_month', $period)))
            ->with('utilityMeter:id,meter_number')
            ->orderBy('payment_date')
            ->orderBy('id')
            ->get();

        return [
            'columns' => ['date' => 'date', 'number' => 'text', 'kind' => 'text', 'details' => 'text', 'paid_to' => 'text', 'property' => 'text', 'bill_month' => 'text', 'meter_number' => 'text', 'meter_reading' => 'text', 'paid_by' => 'text', 'reference' => 'text', 'status' => 'text', 'notes' => 'text', 'amount' => 'amount'],
            'rows' => $expenses->map(function (OtherPayment $expense) {
                $this->keepFile('receipts', $expense->receipt_path, $expense->payment_number, OtherPayment::RECEIPT_DISK);

                return [
                    $expense->payment_date->toDateString(), $expense->payment_number, $this->word('expense_types', $expense->type), $expense->title, $expense->paid_to,
                    $this->names['property']->get($expense->property_id), $expense->billing_month === null ? null : $this->monthName(CarbonImmutable::parse($expense->billing_month)),
                    $expense->utilityMeter?->meter_number, $expense->meter_reading, $this->word('methods', $expense->method), $expense->reference,
                    $this->word('expense_statuses', $expense->status), $expense->notes, (float) $expense->amount,
                ];
            }),
        ];
    }

    /**
     * Maintenance bills paid in the month, and of the work finished in it
     * those still to pay.
     *
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function maintenanceBillsSheet(Company $company, array $period): array
    {
        $jobs = $company->maintenanceJobs()
            ->where('amount', '>', 0)
            ->where(fn (Builder $query) => $query
                ->where(fn (Builder $query) => $this->wherePeriod($query, 'paid_on', $period))
                ->orWhere(fn (Builder $query) => $this->wherePeriod($query->whereNull('paid_on'), 'completed_on', $period)))
            ->orderBy('paid_on')
            ->orderBy('id')
            ->get();

        return [
            'columns' => ['paid_on' => 'date', 'voucher' => 'text', 'job' => 'text', 'details' => 'text', 'paid_to' => 'text', 'property' => 'text', 'invoice_number' => 'text', 'paid_by' => 'text', 'reference' => 'text', 'status' => 'text', 'amount' => 'amount'],
            'rows' => $jobs->map(function (MaintenanceJob $job) {
                $number = $job->voucher_number ?? $job->job_number;
                $this->keepFile('maintenance', $job->invoice_path, "{$number} {$this->word('file_names', 'invoice')}", MaintenanceJob::INVOICE_DISK);
                $this->keepPhotos('maintenance', $number, $job->payment_front_image_path, $job->payment_back_image_path);

                return [
                    $job->paid_on?->toDateString(), $job->voucher_number, $job->job_number, $job->title, $job->vendor_name, $this->names['property']->get($job->property_id),
                    $job->invoice_number, $this->word('methods', $job->payment_method), $job->payment_reference,
                    $this->word('expense_statuses', $job->paid_on === null ? 'pending' : 'paid'), (float) $job->amount,
                ];
            }),
        ];
    }

    /**
     * Cheques dated in the month, and those that moved in it whatever their date.
     *
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function chequesSheet(Company $company, array $period, string $direction): array
    {
        $cheques = $company->cheques()
            ->where('direction', $direction)
            ->where(function (Builder $query) use ($period) {
                foreach (['cheque_date', 'handed_over_on', 'deposited_on', 'cleared_on', 'bounced_on', 'settled_on'] as $column) {
                    $query->orWhere(fn (Builder $query) => $this->wherePeriod($query->whereNotNull($column), $column, $period));
                }
            })
            ->with(['chequeable' => fn (MorphTo $morph) => $morph->morphWith([Contract::class => ['lines:id,contract_id,property_id']])])
            ->orderBy('cheque_date')
            ->orderBy('id')
            ->get();

        return [
            'columns' => ['cheque_date' => 'date', 'cheque_number' => 'text', 'bank' => 'text', 'account_holder' => 'text', $direction === 'received' ? 'client' : 'paid_to' => 'text', 'contract' => 'text', 'property' => 'text', 'from' => 'date', 'until' => 'date', 'status' => 'text', 'submitted_on' => 'date', $direction === 'received' ? 'approved_on' : 'paid_on' => 'date', 'bounced_on' => 'date', 'bounce_reason' => 'text', 'settled_by' => 'text', 'notes' => 'text', 'amount' => 'amount'],
            'rows' => $cheques->map(function (Cheque $cheque) use ($direction) {
                $agreement = $cheque->chequeable;
                [$number, $party] = match (true) {
                    $agreement instanceof Contract => [$agreement->contract_number, $this->names['client']->get($agreement->client_id)],
                    $agreement instanceof RoomRental => [$agreement->rental_number, $this->names['client']->get($agreement->client_id)],
                    $agreement instanceof HeadLease => [$agreement->lease_number, $this->names['landlord']->get($agreement->landlord_id)],
                    $agreement instanceof MaintenanceContract => [$agreement->contract_number, $agreement->vendor_name],
                    default => [null, null],
                };
                $name = trim(($cheque->cheque_number ?? "#{$cheque->id}").' '.$party);
                $this->keepPhotos('cheques', $name, $cheque->front_image_path, $cheque->back_image_path);
                $this->keepFile('cheques', $cheque->settlement_proof_path, "{$name} {$this->word('file_names', 'receipt')}", Cheque::IMAGE_DISK);

                return [
                    $cheque->cheque_date->toDateString(), $cheque->cheque_number, $cheque->bank_name, $cheque->account_holder, $party, $number,
                    $agreement instanceof Contract ? $this->propertyNames($agreement->lines->pluck('property_id')) : $this->names['property']->get($agreement?->property_id),
                    $cheque->period_start?->toDateString(), $cheque->period_end?->toDateString(),
                    $this->word("cheque_statuses_{$direction}", Cheque::SHOWN_AS[$cheque->status] ?? $cheque->status),
                    $cheque->deposited_on?->toDateString(), $cheque->cleared_on?->toDateString(), $cheque->bounced_on?->toDateString(), $cheque->bounce_reason,
                    $this->word('methods', $cheque->settled_by), $cheque->notes, (float) $cheque->amount,
                ];
            }),
        ];
    }

    /**
     * Every room, shop and apartment, who had it and for how many days.
     *
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function unitsSheet(Company $company, array $period): array
    {
        return [
            'columns' => ['property' => 'text', 'kind' => 'text', 'number' => 'text', 'block' => 'text', 'floor' => 'count', 'sleeps' => 'count', 'status' => 'text', 'client' => 'text', 'contract' => 'text', 'from' => 'date', 'until' => 'date', 'days' => 'count', 'days_let' => 'count', 'asking_rent' => 'amount', 'monthly_rent' => 'total'],
            'rows' => $this->unitsOver($company, $this->occupancyDays($period))->map(fn (array $unit) => [
                $unit['property'], $this->word('unit_kinds', $unit['kind']), $unit['number'], $unit['block'], $unit['floor'], $unit['capacity'], $this->word('unit_states', $unit['state']),
                $unit['agreement']['client'] ?? null, $unit['agreement']['number'] ?? null, $unit['agreement']['startsOn'] ?? null, $unit['agreement']['endsOn'] ?? null,
                $unit['days'], $unit['daysLet'], $unit['askingRent'], (float) $unit['rent'],
            ]),
        ];
    }

    /**
     * The people named on the contracts and rentals in force in the month.
     *
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function occupantsSheet(Company $company, array $period): array
    {
        $agreements = $this->agreementsIn($this->agreementRows($company)->whereIn('kind', ['contract', 'short_term'])->where('state', '!=', 'draft'), $period)->keyBy(fn (array $agreement) => "{$agreement['kind']}:{$agreement['id']}");

        return [
            'columns' => ['name' => 'text', 'phone' => 'text', 'nationality' => 'text', 'id_type' => 'text', 'id_number' => 'text', 'employee_number' => 'text', 'client' => 'text', 'contract' => 'text', 'property' => 'text', 'notes' => 'text'],
            'rows' => $company->occupants()->orderBy('full_name')->get()
                ->map(fn (Occupant $occupant) => [$occupant, $agreements->get($occupant->contract_id ? "contract:{$occupant->contract_id}" : "short_term:{$occupant->room_rental_id}")])
                ->filter(fn (array $person) => $person[1] !== null)
                ->map(fn (array $person) => [
                    $person[0]->full_name, $person[0]->phone, $person[0]->nationality, $this->word('document_types', $person[0]->id_type), $person[0]->id_number, $person[0]->employee_number,
                    $person[1]['party'], $person[1]['number'], $this->propertyNames(collect($person[1]['propertyIds'])), $person[0]->notes,
                ])
                ->values(),
        ];
    }

    /**
     * The agreements of `$kind` in force on any day of the month, and
     * whether each began or finished in it.
     *
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function agreementsSheet(Company $company, array $period, string $kind): array
    {
        $agreements = $this->agreementsIn($this->agreementsOf($company, $period)->where('kind', $kind)->where('state', '!=', 'draft'), $period)->sortBy([['startsOn', 'asc'], ['id', 'asc']])->values();
        $isOurs = in_array($kind, ['contract', 'short_term'], true);

        return [
            'columns' => [
                'number' => 'text', ...($isOurs ? ['client' => 'text'] : ['paid_to' => 'text']), ...($kind === 'maintenance' ? ['service' => 'text'] : []), 'property' => 'text',
                ...($isOurs ? ['units' => 'count', 'people' => 'count'] : []), 'from' => 'date', 'until' => 'date', 'status' => 'text', 'in_this_month' => 'text',
                'monthly' => 'amount', 'contract_value' => 'amount', $isOurs ? 'received_this_month' : 'paid_this_month' => 'total', $isOurs ? 'received_so_far' : 'paid_so_far' => 'amount', 'left_to_pay' => 'amount',
            ],
            'rows' => $agreements->map(fn (array $agreement) => [
                $agreement['number'], $agreement['party'], ...($kind === 'maintenance' ? [$this->word('services', $agreement['service'])] : []), $this->propertyNames(collect($agreement['propertyIds'])),
                ...($isOurs ? [$agreement['units'], $agreement['people']] : []), $agreement['startsOn'], $agreement['endsOn'], $this->word('agreement_states', $agreement['state']),
                collect(['began' => $agreement['startsOn'], 'finished' => $agreement['endsOn']])
                    ->filter(fn (?string $day) => $day !== null && $day >= $period['from'] && $day <= $period['to'])
                    ->map(fn (string $day, string $what) => $this->word('in_month', $what))
                    ->implode(', '),
                (float) $agreement['monthly'], (float) $agreement['value'], (float) $agreement['movedInPeriod'], (float) $agreement['moved'], $agreement['left'],
            ]),
        ];
    }

    /**
     * Problems reported, finished or paid in the month, and the work that
     * was still open then.
     *
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function jobsSheet(Company $company, array $period): array
    {
        $jobs = $company->maintenanceJobs()
            ->where(function (Builder $query) use ($period) {
                foreach (['reported_on', 'completed_on', 'paid_on'] as $column) {
                    $query->orWhere(fn (Builder $query) => $this->wherePeriod($query->whereNotNull($column), $column, $period));
                }

                $query->orWhere(fn (Builder $query) => $query->inStage(['open', 'in_progress'])->whereDate('reported_on', '<=', $period['to']));
            })
            ->with(['status', 'category', 'room:id,room_number', 'apartment:id,apartment_number', 'shop:id,shop_number'])
            ->orderBy('reported_on')
            ->orderBy('id')
            ->get();

        return [
            'columns' => ['reported_on' => 'date', 'number' => 'text', 'details' => 'text', 'kind' => 'text', 'property' => 'text', 'place' => 'text', 'priority' => 'text', 'status' => 'text', 'reported_by' => 'text', 'done_by' => 'text', 'started_on' => 'date', 'finished_on' => 'date', 'paid_on' => 'date', 'description' => 'text', 'amount' => 'amount'],
            'rows' => $jobs->map(fn (MaintenanceJob $job) => [
                $job->reported_on?->toDateString(), $job->job_number, $job->title, $job->category?->name, $this->names['property']->get($job->property_id),
                trim(($job->unit_type === 'property' ? '' : $this->word('unit_kinds', $job->unit_type).' '.($job->room?->room_number ?? $job->apartment?->apartment_number ?? $job->shop?->shop_number)).' '.$job->location),
                $this->word('priorities', $job->priority), $job->status?->name, $job->reported_by, $job->vendor_name,
                $job->started_on?->toDateString(), $job->completed_on?->toDateString(), $job->paid_on?->toDateString(), $job->description, $job->amount === null ? null : (float) $job->amount,
            ]),
        ];
    }

    /**
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function visitsSheet(Company $company, array $period): array
    {
        $visits = $company->maintenanceVisits()
            ->where(fn (Builder $query) => $query
                ->where(fn (Builder $query) => $this->wherePeriod($query, 'scheduled_on', $period))
                ->orWhere(fn (Builder $query) => $this->wherePeriod($query, 'completed_on', $period)))
            ->with('contract')
            ->orderBy('scheduled_on')
            ->orderBy('id')
            ->get();

        return [
            'columns' => ['date' => 'date', 'service' => 'text', 'done_by' => 'text', 'contract' => 'text', 'property' => 'text', 'status' => 'text', 'finished_on' => 'date', 'technician' => 'text', 'report_number' => 'text', 'notes' => 'text'],
            'rows' => $visits->map(function (MaintenanceVisit $visit) {
                $this->keepFile('maintenance', $visit->report_path, "{$visit->contract?->contract_number} {$visit->scheduled_on->toDateString()} {$this->word('file_names', 'report')}", MaintenanceVisit::REPORT_DISK);

                return [
                    $visit->scheduled_on->toDateString(), $this->word('services', $visit->contract?->service), $visit->contract?->vendor_name, $visit->contract?->contract_number,
                    $this->names['property']->get($visit->contract?->property_id), $this->word('visit_statuses', $visit->status), $visit->completed_on?->toDateString(),
                    $visit->technician_name, $visit->report_number, $visit->notes,
                ];
            }),
        ];
    }

    /**
     * Everyone who worked for the company on any day of the month.
     *
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function staffSheet(Company $company, array $period): array
    {
        $staff = $company->staffMembers()
            ->where(fn (Builder $query) => $query->whereNull('joined_on')->orWhereDate('joined_on', '<=', $period['to']))
            ->where(fn (Builder $query) => $query->whereNull('left_on')->orWhereDate('left_on', '>=', $period['from']))
            ->with(['role', 'regionalOffice:id,name'])
            ->orderBy('full_name')
            ->get();

        return [
            'columns' => ['number' => 'text', 'name' => 'text', 'job_title' => 'text', 'works_at' => 'text', 'phone' => 'text', 'email' => 'text', 'nationality' => 'text', 'joined_on' => 'date', 'left_on' => 'date', 'status' => 'text'],
            'rows' => $staff->map(fn (StaffMember $member) => [
                $member->employee_number, $member->full_name, $member->role?->name, $this->names['property']->get($member->property_id) ?? $member->regionalOffice?->name ?? $this->word('summary', 'head_office'),
                $member->phone, $member->email, $member->nationality, $member->joined_on?->toDateString(), $member->left_on?->toDateString(), $this->word('staff_statuses', $member->status),
            ]),
        ];
    }

    /**
     * The salaries for the month, whenever they were paid.
     *
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function salariesSheet(Company $company, array $period): array
    {
        return [
            'columns' => ['name' => 'text', 'basic_salary' => 'total', 'allowances' => 'total', 'taken_off' => 'total', 'additions' => 'total', 'bonuses' => 'total', 'deductions' => 'total', 'net_pay' => 'total', 'paid' => 'total', 'left_to_pay' => 'total', 'status' => 'text', 'paid_on' => 'date', 'notes' => 'text'],
            'rows' => $this->wherePeriod($company->salaryPayments(), 'period', $period)->get()
                ->map(fn (SalaryPayment $salary) => [
                    $this->names['staff']->get($salary->staff_member_id), (float) $salary->basic_salary, (float) $salary->allowances, (float) $salary->absence_deduction, (float) $salary->additions, (float) $salary->bonuses,
                    (float) $salary->deductions, (float) $salary->net_pay, (float) $salary->amount_paid, $salary->remaining(), $this->word('salary_statuses', $salary->status),
                    $salary->paid_on?->toDateString(), $salary->note,
                ])
                ->sortBy(0)
                ->values(),
        ];
    }

    /**
     * Salary money paid out in the month, whichever month it was for.
     *
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function salaryPayoutsSheet(Company $company, array $period): array
    {
        $payouts = $this->wherePeriod(SalaryPayout::query()->where('company_id', $company->id), 'paid_on', $period)->with('salaryPayment')->orderBy('paid_on')->orderBy('id')->get();

        return [
            'columns' => ['date' => 'date', 'name' => 'text', 'salary_month' => 'text', 'paid_by' => 'text', 'reference' => 'text', 'amount' => 'total'],
            'rows' => $payouts->map(function (SalaryPayout $payout) {
                $name = $this->names['staff']->get($payout->salaryPayment?->staff_member_id);
                $this->keepFile('salaries', $payout->proof_path, "{$name} {$payout->paid_on->toDateString()}", SalaryPayout::PROOF_DISK);

                return [
                    $payout->paid_on->toDateString(), $name, $payout->salaryPayment === null ? null : $this->monthName($payout->salaryPayment->period->toImmutable()),
                    $this->word('methods', $payout->payment_method), $payout->reference, (float) $payout->amount,
                ];
            }),
        ];
    }

    /**
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function attendanceSheet(Company $company, array $period): array
    {
        return [
            'columns' => ['date' => 'date', 'name' => 'text', 'status' => 'text', 'check_in' => 'text', 'check_out' => 'text', 'notes' => 'text'],
            'rows' => $this->wherePeriod($company->staffAttendances(), 'work_date', $period)->orderBy('work_date')->get()
                ->map(fn (StaffAttendance $day) => [
                    $day->work_date->toDateString(), $this->names['staff']->get($day->staff_member_id), $this->word('attendance_statuses', $day->status),
                    StaffAttendance::shortTime($day->check_in), StaffAttendance::shortTime($day->check_out), $day->note,
                ])
                ->sortBy([[0, 'asc'], [1, 'asc']])
                ->values(),
        ];
    }

    /**
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function leaveSheet(Company $company, array $period): array
    {
        return [
            'columns' => ['name' => 'text', 'kind' => 'text', 'from' => 'date', 'until' => 'date', 'days' => 'count', 'status' => 'text', 'with_pay' => 'text', 'reason' => 'text', 'notes' => 'text'],
            'rows' => $company->staffLeaves()->overlapping(CarbonImmutable::parse($period['from']), CarbonImmutable::parse($period['to']))->orderBy('starts_on')->get()
                ->map(fn (StaffLeave $leave) => [
                    $this->names['staff']->get($leave->staff_member_id), $this->word('leave_types', $leave->type), $leave->starts_on->toDateString(), $leave->ends_on->toDateString(), $leave->days,
                    $this->word('leave_statuses', $leave->status), $leave->isApproved() ? $this->word('yes_no', $leave->is_paid ? 'yes' : 'no') : null, $leave->reason, $leave->decision_note,
                ]),
        ];
    }

    /**
     * Commissions or deposits received in the month.
     *
     * @param  array{from: string, to: string}  $period
     * @param  class-string<Commission|Deposit>  $model
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function extraMoneySheet(Company $company, array $period, string $model): array
    {
        return [
            'columns' => ['date' => 'date', 'number' => 'text', 'client' => 'text', 'contract' => 'text', 'property' => 'text', 'paid_by' => 'text', 'cheque_number' => 'text', 'bank' => 'text', 'status' => 'text', 'notes' => 'text', 'amount' => 'amount', 'settled' => 'amount', 'still_held' => 'amount'],
            'rows' => $this->wherePeriod($model::query()->where('company_id', $company->id), 'received_on', $period)->with('agreement')->orderBy('received_on')->orderBy('id')->get()
                ->map(function (Commission|Deposit $record) {
                    $number = $record->{$record::NUMBER_COLUMN};
                    $this->keepPhotos('receipts', $number, $record->front_image_path, $record->back_image_path);

                    return [
                        $record->received_on?->toDateString(), $number, $this->names['client']->get($record->client_id), $record->agreement?->contract_number ?? $record->agreement?->rental_number,
                        $this->names['property']->get($record->property_id), $this->word('methods', $record->method), $record->cheque_number, $record->bank_name,
                        $this->word('standings', $record->standing()), $record->notes, (float) $record->amount, (float) $record->settled_amount, $record->remaining(),
                    ];
                }),
        ];
    }

    /**
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function extraIncomeSheet(Company $company, array $period): array
    {
        return [
            'columns' => ['date' => 'date', 'number' => 'text', 'details' => 'text', 'received_from' => 'text', 'property' => 'text', 'paid_by' => 'text', 'invoice_number' => 'text', 'status' => 'text', 'notes' => 'text', 'amount' => 'amount', 'settled' => 'amount', 'still_held' => 'amount'],
            'rows' => $this->wherePeriod(ExtraIncome::query()->where('company_id', $company->id), 'received_on', $period)->orderBy('received_on')->orderBy('id')->get()
                ->map(function (ExtraIncome $income) {
                    $this->keepFile('receipts', $income->invoice_path, $income->income_number, ExtraIncome::INVOICE_DISK);

                    return [
                        $income->received_on->toDateString(), $income->income_number, $income->title, $income->received_from, $this->names['property']->get($income->property_id),
                        $this->word('methods', $income->method), $income->invoice_number, $this->word('standings', $income->standing()), $income->notes,
                        (float) $income->amount, (float) $income->settled_amount, $income->remaining(),
                    ];
                }),
        ];
    }

    /**
     * Extra payments given back, passed on, kept or used for rent in the month.
     *
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function settlementsSheet(Company $company, array $period): array
    {
        return [
            'columns' => ['date' => 'date', 'number' => 'text', 'kind' => 'text', 'what_happened' => 'text', 'paid_to' => 'text', 'property' => 'text', 'paid_by' => 'text', 'reference' => 'text', 'reason' => 'text', 'notes' => 'text', 'amount' => 'total'],
            'rows' => $this->wherePeriod(Settlement::query()->where('company_id', $company->id), 'settled_on', $period)->with('settleable')->orderBy('settled_on')->orderBy('id')->get()
                // Camp staff and removed records aside, a settlement always has its money.
                ->filter(fn (Settlement $settlement) => $settlement->settleable !== null)
                ->map(function (Settlement $settlement) {
                    $source = $settlement->settleable;
                    $number = $source->{$source::NUMBER_COLUMN};
                    $this->keepPhotos('receipts', "{$number} {$this->word('settlement_types', $settlement->type)}", $settlement->front_image_path, $settlement->back_image_path);

                    return [
                        $settlement->settled_on->toDateString(), $number, $this->word('category', $settlement->settleable_type), $this->word('settlement_types', $settlement->type), $settlement->paid_to,
                        $this->names['property']->get($source->property_id), $this->word('methods', $settlement->method), $settlement->reference, $this->word('keep_reasons', $settlement->reason),
                        $settlement->notes, (float) $settlement->amount,
                    ];
                })
                ->values(),
        ];
    }

    /**
     * VAT placed in the month as on the VAT list.
     *
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function vatSheet(Company $company, array $period): array
    {
        return [
            'columns' => ['date' => 'date', 'kind' => 'text', 'number' => 'text', 'name' => 'text', 'property' => 'text', 'from' => 'date', 'until' => 'date', 'status' => 'text', 'full_amount' => 'amount', 'vat_received' => 'total', 'vat_paid' => 'total'],
            'rows' => $this->wherePeriod($this->vatQuery($company), 'counts_on', $period)->with(self::vatRelations())->orderBy('counts_on')->orderBy('id')->get()
                ->map(function (VatEntry $entry) {
                    $vat = self::vatDetails($entry);

                    return [
                        $entry->counts_on->toDateString(), $this->word('vat_kinds', $vat['kind']), $vat['number'], $vat['party'], $this->names['property']->get($entry->property_id), $vat['start'], $vat['end'],
                        $this->word('vat_statuses', $vat['settledOn'] === null ? 'to_come' : 'settled'), $vat['base'],
                        $vat['direction'] === 'in' ? $vat['amount'] : null, $vat['direction'] === 'out' ? $vat['amount'] : null,
                    ];
                }),
        ];
    }

    /**
     * Quotations written or sent in the month.
     *
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function quotationsSheet(Company $company, array $period): array
    {
        $moments = $this->momentsOf($company, $period);

        $company->quotationSends()->whereBetween('created_at', $moments)->with('quotation')->get()
            ->each(fn (QuotationSend $send) => $this->keepFile('documents', $send->pdf_path, "{$send->quotation?->quotation_number} {$send->recipient_name}", QuotationSend::DISK));

        return [
            'columns' => ['date' => 'date', 'number' => 'text', 'name' => 'text', 'sent_to' => 'text', 'phone' => 'text', 'email' => 'text', 'status' => 'text', 'last_sent_on' => 'date'],
            'rows' => $company->quotations()
                ->where(fn (Builder $query) => $query->whereBetween('created_at', $moments)->orWhereHas('sends', fn (Builder $sends) => $sends->whereBetween('created_at', $moments)))
                ->orderBy('id')
                ->get()
                ->map(fn (Quotation $quotation) => [
                    $this->localDay($company, $quotation->created_at), $quotation->quotation_number, $quotation->name, $quotation->recipient_name, $quotation->recipient_phone, $quotation->recipient_email,
                    $this->word('quotation_statuses', $quotation->status), $quotation->last_sent_at === null ? null : $this->localDay($company, $quotation->last_sent_at),
                ]),
        ];
    }

    /**
     * Property documents added in the month, or running out in it.
     *
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function propertyDocumentsSheet(Company $company, array $period): array
    {
        $moments = $this->momentsOf($company, $period);

        return $this->documentsSheet(PropertyDocument::query()->whereIn('property_id', $company->properties()->select('properties.id')), $moments, $period, 'property', fn (PropertyDocument $document) => $this->names['property']->get($document->property_id), $company);
    }

    /**
     * Contract documents added in the month, or running out in it.
     *
     * @param  array{from: string, to: string}  $period
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function contractDocumentsSheet(Company $company, array $period): array
    {
        $moments = $this->momentsOf($company, $period);

        return $this->documentsSheet(ContractDocument::query()->whereIn('contract_id', $company->contracts()->select('contracts.id'))->with('contract'), $moments, $period, 'contract', fn (ContractDocument $document) => $document->contract?->contract_number, $company);
    }

    /**
     * @param  Builder<PropertyDocument>|Builder<ContractDocument>  $documents
     * @param  array{0: CarbonImmutable, 1: CarbonImmutable}  $moments
     * @param  array{from: string, to: string}  $period
     * @param  callable(PropertyDocument|ContractDocument): ?string  $belongsTo
     * @return array{columns: array<string, string>, rows: Collection<int, list<mixed>>}
     */
    private function documentsSheet(Builder $documents, array $moments, array $period, string $owner, callable $belongsTo, Company $company): array
    {
        return [
            'columns' => ['added_on' => 'date', $owner => 'text', 'kind' => 'text', 'details' => 'text', 'number' => 'text', 'issued_on' => 'date', 'runs_out_on' => 'date', 'notes' => 'text'],
            'rows' => $documents
                ->where(fn (Builder $query) => $query->whereBetween('created_at', $moments)->orWhere(fn (Builder $query) => $this->wherePeriod($query, 'expires_on', $period)))
                ->orderBy('id')
                ->get()
                ->map(function (PropertyDocument|ContractDocument $document) use ($belongsTo, $company) {
                    $kind = $this->word('document_types', $document->document_type);

                    // Uploads are kept as their public address; one typed in by hand is a link elsewhere.
                    if (str_starts_with((string) $document->file_url, '/storage/')) {
                        $this->keepFile('documents', Str::after($document->file_url, '/storage/'), "{$belongsTo($document)} {$kind}", 'public');
                    }

                    return [
                        $this->localDay($company, $document->created_at), $belongsTo($document), $kind, $document->title, $document->document_number,
                        $document->issued_on?->toDateString(), $document->expires_on?->toDateString(), $document->notes,
                    ];
                }),
        ];
    }

    /**
     * The properties each client payment was for, by name.
     *
     * @param  Collection<int, int>  $paymentIds
     * @return Collection<int, string>
     */
    private function propertiesPaidFor(Company $company, Collection $paymentIds): Collection
    {
        return $paymentIds->isEmpty() ? collect() : $this->clientPaymentParts($company)
            ->whereIn('payment_id', $paymentIds)
            ->get()
            ->groupBy('payment_id')
            ->map(fn (Collection $parts) => $this->propertyNames($parts->pluck('property_id')));
    }

    /**
     * @param  Collection<int, int|string|null>  $ids
     */
    private function propertyNames(Collection $ids): string
    {
        return $ids->unique()->map(fn (int|string|null $id) => $this->names['property']->get($id))->filter()->sort()->implode(', ');
    }

    /**
     * The first and last moment of the month where the company works, for
     * what is stamped with a time.
     *
     * @param  array{from: string, to: string}  $period
     * @return array{0: CarbonImmutable, 1: CarbonImmutable}
     */
    private function momentsOf(Company $company, array $period): array
    {
        $timezone = $company->localNow()->getTimezone();

        return [
            CarbonImmutable::parse($period['from'], $timezone)->startOfDay()->setTimezone(config('app.timezone')),
            CarbonImmutable::parse($period['to'], $timezone)->endOfDay()->setTimezone(config('app.timezone')),
        ];
    }

    private function localDay(Company $company, \DateTimeInterface $moment): string
    {
        return CarbonImmutable::instance($moment)->setTimezone($company->localNow()->getTimezone())->toDateString();
    }

    private function monthName(CarbonImmutable $month): string
    {
        return $month->locale($this->monthLocale)->translatedFormat('F Y');
    }

    /**
     * Put both sides of a photographed cheque or receipt with the month's files.
     */
    private function keepPhotos(string $folder, string $name, ?string $front, ?string $back): void
    {
        $this->keepFile($folder, $front, $back === null ? $name : "{$name} {$this->word('file_names', 'front')}");
        $this->keepFile($folder, $back, "{$name} {$this->word('file_names', 'back')}");
    }

    private function keepFile(string $folder, ?string $path, string $name, string $disk = Cheque::IMAGE_DISK): void
    {
        if ($path !== null && $path !== '') {
            $this->monthFiles[] = ['folder' => $folder, 'name' => $name, 'disk' => $disk, 'path' => $path];
        }
    }

    /**
     * A status, kind or label in the language of the download. One the
     * translations do not know is shown as it is saved, and none as nothing.
     */
    private function word(string $group, ?string $key): ?string
    {
        if ($key === null || $key === '') {
            return null;
        }

        return Lang::has("month_download.{$group}.{$key}", $this->monthLocale)
            ? Lang::get("month_download.{$group}.{$key}", [], $this->monthLocale)
            : Str::headline($key);
    }
}
