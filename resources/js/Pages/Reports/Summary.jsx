import ChangeBadge from '@/Components/ChangeBadge';
import DataTable, { TotalsRow } from '@/Components/DataTable';
import { CASH_CATEGORIES, CASH_IN, CASH_OUT, presentCategories } from '@/Components/FinanceBadges';
import { usePeriodLabel } from '@/Components/PeriodFilter';
import { MonthlyAreaChart } from '@/Components/ReportCharts';
import ReportLayout, { Amount, Figures, ReportSection, ShareBar, useAmountFormat } from '@/Components/ReportLayout';
import { useCalendarFormat } from '@/Components/StaffBadges';
import StatCard from '@/Components/StatCard';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link, router } from '@inertiajs/react';
import { ArrowDownLeftIcon, ArrowUpRightIcon, DoorOpenIcon, PresentationIcon, ScaleIcon } from 'lucide-react';
import { useState } from 'react';
import { DateRange, FilterCard, FiguresHeading, PeriodField, PropertyField, ReportDownload, headingLine, inWords } from './Partials/ReportKit';

const sum = (totals, categories) => categories.reduce((total, category) => total + (totals?.[category]?.amount ?? 0), 0);

/**
 * The overall summary: everything for the dates chosen, of the whole
 * company or one property. What was received and paid out and the profit,
 * the contracts, how full the units were, and each property and month side
 * by side, ending with the calculation of the profit.
 */
export default function Summary({ company, ...props }) {
    const { t } = useTranslation();

    if (company === null) {
        return <ReportLayout title={t('reports.summary.title')} description={t('reports.summary.description')} icon={PresentationIcon} company={null} />;
    }

    return <Report company={company} {...props} />;
}

function Report({ company, prepared, period, previousPeriod, filters, propertyOptions, cash, previousCash, months, contracts, occupancy, billing, cheques, maintenance, staff, properties }) {
    const { t, formatCurrency, formatDate, formatNumber, formatPercent } = useTranslation();
    const { full, range } = usePeriodLabel();
    const { formatMonth } = useCalendarFormat();
    const amount = useAmountFormat();
    const [isLoading, setIsLoading] = useState(false);

    const visit = (changes) =>
        router.get(route('reports.summary'), Object.fromEntries(Object.entries({ ...filters, ...changes }).filter(([, value]) => value !== '')), {
            preserveState: true,
            preserveScroll: true,
            replace: true,
            onStart: () => setIsLoading(true),
            onFinish: () => setIsLoading(false),
        });

    const title = t('reports.summary.title');
    const currency = company.currency;
    const money = (value) => formatCurrency(value, currency);
    const amountsIn = t('reports.common.amountsIn', { currency });
    const total = t('reports.common.total');
    const preparedLine = t('reports.common.prepared', { date: formatDate(prepared.date), time: prepared.time, name: prepared.by });
    const previousLabel = previousPeriod ? range(previousPeriod) : null;
    const covers = [full(period), previousLabel && t('reports.common.comparedWith', { period: previousLabel })].filter(Boolean).join(' · ');
    const applied = inWords([[t('finance.overview.property.label'), propertyOptions.find((property) => String(property.id) === filters.property)?.name ?? t('finance.overview.property.all')]]);
    const header = (id) => t(`reports.summary.columns.${id}`);
    const section = (key, values) => ({ title: t(`reports.summary.sections.${key}.title`), description: t(`reports.summary.sections.${key}.description`, values) });
    const kindName = (kind) => t(`reports.summary.contractKinds.${kind}`);
    const unitKindName = (kind) => t(`reports.occupancy.kinds.${kind}`);
    const rate = (value) => (value === null ? '—' : formatPercent(value));
    const isPartOfTime = period.from !== null;
    const onDay = { date: formatDate(occupancy.on) };

    const inCategories = presentCategories(CASH_IN, cash);
    const outCategories = presentCategories(CASH_OUT, cash);
    const received = sum(cash, inCategories);
    const paidOut = sum(cash, outCategories);
    const profit = received - paidOut;
    const before = previousCash ? { received: sum(previousCash, inCategories), paidOut: sum(previousCash, outCategories) } : null;
    const change = (current, previous, isGoodWhenUp = true, compact = false) => <ChangeBadge current={current} previous={previous} isGoodWhenUp={isGoodWhenUp} previousLabel={previousLabel} compact={compact} />;
    const signed = (value) => <span className={cn('tabular-nums', value < 0 && 'text-destructive')}>{amount(value)}</span>;

    const count = (id, value, name = header(id)) => ({ id, header: name, align: 'end', cell: (row) => <span className="tabular-nums">{formatNumber(value(row))}</span> });
    const amountColumn = (id, value, className, name = header(id)) => ({ id, header: name, align: 'end', cell: (row) => <Amount value={value(row)} className={className} /> });
    const rateColumn = (value, name) => ({
        id: 'rate',
        header: name,
        className: 'w-44',
        cell: (row) =>
            (value(row) ?? null) === null ? (
                <span className="text-muted-foreground">—</span>
            ) : (
                <div className="flex items-center gap-2">
                    <ShareBar value={value(row)} max={100} />
                    <span className="w-12 text-end text-xs font-medium tabular-nums">{formatPercent(value(row))}</span>
                </div>
            ),
    });

    const contractColumns = [
        { id: 'kind', header: header('kind'), cell: (row) => <span className="font-medium whitespace-nowrap">{kindName(row.kind)}</span> },
        count('count', (row) => row.count),
        ...(isPartOfTime ? [count('started', (row) => row.started), count('ended', (row) => row.ended)] : []),
        amountColumn('monthly', (row) => row.monthly),
        amountColumn('moved', (row) => row.moved, 'font-semibold'),
        amountColumn('left', (row) => row.left),
    ];
    const contractSums = (direction) => {
        const rows = contracts.filter((row) => row.direction === direction);
        const of = (key) => rows.reduce((all, row) => all + row[key], 0);

        return { kind: t(`reports.contracts.directions.${direction}`), count: formatNumber(of('count')), started: formatNumber(of('started')), ended: formatNumber(of('ended')), monthly: amount(of('monthly')), moved: amount(of('moved')), left: amount(of('left')) };
    };

    const unitHeader = (id) => t(`reports.occupancy.columns.${id}`);
    const unitColumns = [
        { id: 'kind', header: unitHeader('kind'), cell: (row) => <span className="font-medium">{unitKindName(row.kind)}</span> },
        count('total', (row) => row.total, unitHeader('total')),
        count('occupied', (row) => row.occupied, unitHeader('occupied')),
        count('vacant', (row) => row.available, unitHeader('vacant')),
        rateColumn((row) => row.occupancyRate, unitHeader('rate')),
        ...(isPartOfTime
            ? [
                  { id: 'periodRate', header: unitHeader('periodRate'), align: 'end', cell: (row) => <span className="tabular-nums">{rate(row.periodRate)}</span> },
                  count('newlyLet', (row) => row.newlyLet, t('reports.occupancy.movements.newlyLet')),
                  count('freed', (row) => row.freed, t('reports.occupancy.movements.freed')),
              ]
            : []),
        amountColumn('rent', (row) => row.rent, 'font-medium', unitHeader('rentNow')),
        amountColumn('lostRent', (row) => row.lostRent, undefined, unitHeader('lostRent')),
    ];
    const unitTotals = {
        kind: total,
        total: formatNumber(occupancy.total),
        occupied: formatNumber(occupancy.occupied),
        vacant: formatNumber(occupancy.available),
        rate: rate(occupancy.occupancyRate),
        periodRate: rate(occupancy.periodRate),
        newlyLet: formatNumber(occupancy.newlyLet),
        freed: formatNumber(occupancy.freed),
        rent: amount(occupancy.rent),
        lostRent: amount(occupancy.lostRent),
    };

    const moneyColumns = [
        amountColumn('received', (row) => row.in),
        amountColumn('paidOut', (row) => row.out),
        { id: 'profit', header: header('profit'), align: 'end', cell: (row) => <span className="font-semibold">{signed(row.in - row.out)}</span> },
    ];
    const moneyTotals = { received: amount(received), paidOut: amount(paidOut), profit: signed(profit) };
    const propertyColumns = [
        {
            id: 'property',
            header: t('reports.common.columns.property'),
            cell: (row) =>
                row.id === null ? (
                    <span className="text-muted-foreground">{t('reports.summary.elsewhere')}</span>
                ) : (
                    <Link href={route('properties.show', row.id)} className="flex flex-col items-start underline-offset-4 hover:text-brand-ink hover:underline">
                        <span dir="auto" className="font-medium">
                            {row.name}
                        </span>
                        <span className="text-xs text-muted-foreground">{row.code}</span>
                    </Link>
                ),
        },
        {
            id: 'occupied',
            header: header('occupied'),
            align: 'end',
            cell: ({ occupancy: units }) => (units ? <span className="tabular-nums">{`${formatNumber(units.occupied)} / ${formatNumber(units.total)}`}</span> : <span className="text-muted-foreground">—</span>),
        },
        rateColumn((row) => row.occupancy?.occupancyRate, unitHeader('rate')),
        ...moneyColumns,
    ];
    const monthColumns = [{ id: 'month', header: t('reports.common.columns.month'), cell: (row) => <span className="font-medium whitespace-nowrap">{formatMonth(row.month)}</span> }, ...moneyColumns];

    // The calculation: what came in by kind, what went out by kind, and the profit between them.
    const line = (category) => ({ key: category, category, isIn: inCategories.includes(category), label: t(`finance.categories.${category}`), count: cash[category].count, amount: cash[category].amount, before: previousCash?.[category]?.amount });
    const isUsed = (row) => row.amount !== 0 || (row.before ?? 0) !== 0;
    const calculation = [
        ...inCategories.map(line).filter(isUsed),
        { key: 'received', isTotal: true, isIn: true, label: t('reports.summary.totalReceived'), amount: received, before: before?.received },
        ...outCategories.map(line).filter(isUsed),
        { key: 'paidOut', isTotal: true, isIn: false, label: t('reports.summary.totalPaidOut'), amount: paidOut, before: before?.paidOut },
    ];
    const calculationColumns = [
        {
            id: 'item',
            header: header('item'),
            cell: (row) => {
                const category = CASH_CATEGORIES[row.category];

                return (
                    <span className={cn('flex items-center gap-2', row.isTotal && 'font-semibold')}>
                        {category && <category.icon className="size-4 shrink-0" style={{ color: category.color }} />}
                        {row.label}
                    </span>
                );
            },
        },
        { id: 'detail', header: header('detail'), cell: (row) => <span className="text-muted-foreground">{row.count === undefined ? '' : t('reports.common.payments', { count: row.count })}</span> },
        amountColumn('amount', (row) => row.amount),
        ...(before ? [amountColumn('before', (row) => row.before ?? 0, 'text-muted-foreground'), { id: 'change', header: header('change'), align: 'end', cell: (row) => change(row.amount, row.before, row.isIn, true) }] : []),
    ].map((column) => (column.id === 'amount' ? { ...column, cell: (row) => <Amount value={row.amount} className={cn(row.isTotal && 'font-semibold')} /> } : column));
    const profitBefore = before ? before.received - before.paidOut : null;

    const figure = (key, value, detail, tone) => ({ label: t(`reports.summary.figures.${key}`), value, detail, tone });
    const inPeriod = t('reports.common.inPeriod');
    const figures = [
        billing && {
            key: 'billing',
            items: [
                figure('invoiced', money(billing.invoiced.amount), t('reports.common.invoices', { count: billing.invoiced.count })),
                figure('owedToday', money(billing.receivables.total), t('reports.summary.figures.owedTodayDetail')),
                figure('overdueInvoices', money(billing.receivables.overdue.amount), t('reports.common.invoices', { count: billing.receivables.overdue.count }), billing.receivables.overdue.count > 0 ? 'warning' : undefined),
                figure('rentOwed', money(billing.receivables.rent.amount), t('reports.common.tenants', { count: billing.receivables.rent.count }), billing.receivables.rent.count > 0 ? 'warning' : undefined),
            ],
        },
        cheques && {
            key: 'cheques',
            items: [
                ['chequesCleared', cheques.cleared],
                ['chequesPaid', cheques.paid],
                ['chequesBounced', cheques.bounced, cheques.bounced.count > 0 ? 'negative' : undefined],
                ['chequesHeld', cheques.held],
                ['chequesDue', cheques.dueToPay],
            ].map(([key, value, tone]) => figure(key, money(value.amount), t('reports.common.cheques', { count: value.count }), tone)),
        },
        {
            key: 'maintenance',
            items: [
                figure('jobsReported', formatNumber(maintenance.reported), inPeriod),
                figure('jobsCompleted', formatNumber(maintenance.completed), inPeriod),
                figure('jobsOpen', formatNumber(maintenance.open), t('reports.summary.figures.jobsOpenDetail', { count: maintenance.urgent }), maintenance.urgent > 0 ? 'warning' : undefined),
                figure('billsUnpaid', money(maintenance.unpaid.amount), t('reports.common.bills', { count: maintenance.unpaid.count })),
            ],
        },
        staff && {
            key: 'staff',
            items: [
                figure('headcount', formatNumber(staff.headcount), t('reports.summary.figures.headcountDetail', { count: staff.onLeave })),
                figure('joinedLeft', `${formatNumber(staff.joined)} / ${formatNumber(staff.left)}`, inPeriod),
                figure('salaries', money(staff.net), t('reports.summary.figures.salariesDetail', { amount: money(staff.pending.amount) })),
                figure('attendance', rate(staff.attendanceRate), t('reports.summary.figures.attendanceDetail')),
            ],
        },
    ].filter(Boolean);

    const load = async () => {
        const moneyHeaders = ['received', 'paidOut', 'profit'].map((id) => ({ header: header(id), type: 'amount' }));
        const withProfit = (row) => [row.in, row.out, row.in - row.out];
        const heading = (key, meaning) => headingLine(section(key, onDay).title, meaning);

        return [
            {
                name: title,
                columns: [{ header: header('item'), width: 34 }, { header: header('detail'), width: before ? 34 : 46 }, { header: header('amount'), width: before ? 16 : 20, type: 'amount' }, { header: header('before'), width: before ? 16 : 0, type: 'amount' }],
                rows: [
                    heading('contracts', header('moved')),
                    ...contracts.map((row) => [kindName(row.kind), t('reports.summary.contractsDetail', { count: formatNumber(row.count), started: formatNumber(row.started), ended: formatNumber(row.ended) }), row.moved]),
                    [],
                    heading('occupancy', unitHeader('rentNow')),
                    ...occupancy.kinds.map((row) => [unitKindName(row.kind), t('reports.summary.occupancyDetail', { occupied: formatNumber(row.occupied), total: formatNumber(row.total), rate: rate(row.occupancyRate) }), row.rent]),
                    [],
                    ...(properties.length > 0
                        ? [heading('properties', header('profit')), ...properties.map((row) => [row.name ?? t('reports.summary.elsewhere'), t('reports.summary.propertyDetail', { received: amount(row.in), paidOut: amount(row.out) }), row.in - row.out]), []]
                        : []),
                    ...figures.flatMap(({ key, items }) => [heading(key), ...items.map((item) => [item.label, [item.value, item.detail].filter(Boolean).join(' · ')]), []]),
                    heading('calculation'),
                    ...calculation.map((row) => [row.label, row.count === undefined ? '' : t('reports.common.payments', { count: row.count }), row.amount, row.before ?? null]),
                ].map((cells) => Object.assign(
                    Array.from({ length: 4 }, (_, index) => cells[index] ?? null),
                    { isHeading: cells.isHeading },
                )),
                totals: [header('profit'), '', profit, profitBefore],
            },
            {
                name: section('contracts').title,
                columns: [{ header: header('kind') }, ...['count', 'started', 'ended'].map((id) => ({ header: header(id), type: 'count' })), ...['monthly', 'moved', 'left'].map((id) => ({ header: header(id), type: 'amount' }))],
                rows: contracts.map((row) => [kindName(row.kind), row.count, row.started, row.ended, row.monthly, row.moved, row.left]),
            },
            {
                name: section('occupancy').title,
                columns: [{ header: unitHeader('kind') }, ...['total', 'occupied', 'vacant'].map((id) => ({ header: unitHeader(id), type: 'count' })), { header: unitHeader('rate') }, ...['rentNow', 'lostRent'].map((id) => ({ header: unitHeader(id), type: 'amount' }))],
                rows: occupancy.kinds.map((row) => [unitKindName(row.kind), row.total, row.occupied, row.available, rate(row.occupancyRate), row.rent, row.lostRent]),
                totals: [total, occupancy.total, occupancy.occupied, occupancy.available, rate(occupancy.occupancyRate), occupancy.rent, occupancy.lostRent],
            },
            ...(properties.length > 0
                ? [
                      {
                          name: section('properties').title,
                          columns: [{ header: t('reports.common.columns.property') }, { header: unitHeader('total'), type: 'count' }, { header: unitHeader('occupied'), type: 'count' }, ...moneyHeaders],
                          rows: properties.map((row) => [row.name ?? t('reports.summary.elsewhere'), row.occupancy?.total ?? null, row.occupancy?.occupied ?? null, ...withProfit(row)]),
                          totals: [total, occupancy.total, occupancy.occupied, received, paidOut, profit],
                      },
                  ]
                : []),
            ...(months.length > 1
                ? [{ name: section('months').title, columns: [{ header: t('reports.common.columns.month') }, ...moneyHeaders], rows: months.map((row) => [formatMonth(row.month), ...withProfit(row)]), totals: [total, received, paidOut, profit] }]
                : []),
        ];
    };

    return (
        <ReportLayout
            title={title}
            description={t('reports.summary.description')}
            icon={PresentationIcon}
            routeName="reports.summary"
            company={company}
            prepared={prepared}
            period={period}
            actions={
                <ReportDownload
                    fileName={`overall-summary-${period.from ? `${period.from}_${period.to}` : 'all-time'}`}
                    title={title}
                    company={company}
                    covers={full(period)}
                    preparedLine={preparedLine}
                    notes={[applied, amountsIn]}
                    figures={[
                        { label: t('reports.summary.stats.received'), value: money(received) },
                        { label: t('reports.summary.stats.paidOut'), value: money(paidOut) },
                        { label: t('reports.summary.stats.profit'), value: money(profit) },
                        { label: t('reports.summary.stats.occupancy', onDay), value: rate(occupancy.occupancyRate) },
                    ]}
                    rowCount={1}
                    load={load}
                />
            }
            toolbar={
                <FilterCard isFiltered={filters.period !== '' || filters.property !== ''} onReset={() => visit({ period: '', property: '' })}>
                    <PeriodField period={period} onChange={(value) => visit({ period: value })} />
                    <DateRange period={period} onChange={(value) => visit({ period: value })} />
                    <PropertyField properties={propertyOptions} chosen={filters.property} onChange={(property) => visit({ property })} />
                </FilterCard>
            }
        >
            <p className="hidden text-sm print:block">{applied}</p>

            <div aria-busy={isLoading} className={cn('flex flex-col gap-6 transition-opacity lg:gap-8', isLoading && 'opacity-60')}>
                <section aria-labelledby="overall-summary" className="flex flex-col gap-4">
                    <FiguresHeading id="overall-summary" title={t('reports.summary.headline')} covers={covers} preparedLine={preparedLine} />
                    <div className="grid gap-3 min-[430px]:grid-cols-2 sm:gap-4 xl:grid-cols-4 print:grid-cols-4">
                        <StatCard
                            icon={ArrowDownLeftIcon}
                            tone="success"
                            label={t('reports.summary.stats.received')}
                            value={money(received)}
                            detail={t('reports.common.payments', { count: inCategories.reduce((all, category) => all + cash[category].count, 0) })}
                            badge={before && change(received, before.received)}
                        />
                        <StatCard
                            icon={ArrowUpRightIcon}
                            tone="gold"
                            label={t('reports.summary.stats.paidOut')}
                            value={money(paidOut)}
                            detail={t('reports.common.payments', { count: outCategories.reduce((all, category) => all + cash[category].count, 0) })}
                            badge={before && change(paidOut, before.paidOut, false)}
                        />
                        <StatCard
                            icon={ScaleIcon}
                            tone={profit < 0 ? 'danger' : 'primary'}
                            label={t('reports.summary.stats.profit')}
                            value={money(profit)}
                            detail={profit < 0 ? t('reports.summary.stats.loss') : received === 0 ? t('reports.summary.stats.noIncome') : t('reports.summary.stats.profitDetail', { rate: formatPercent((profit / received) * 100) })}
                            badge={before && change(profit, profitBefore)}
                        />
                        <StatCard
                            icon={DoorOpenIcon}
                            tone="violet"
                            label={t('reports.summary.stats.occupancy', onDay)}
                            value={rate(occupancy.occupancyRate)}
                            meter={occupancy.occupancyRate ?? 0}
                            detail={t('reports.summary.stats.occupancyDetail', { occupied: formatNumber(occupancy.occupied), total: formatNumber(occupancy.total) })}
                        />
                    </div>
                </section>

                <ReportSection title={section('contracts').title} description={`${section('contracts').description} ${amountsIn}`} flush>
                    <DataTable
                        columns={contractColumns}
                        rows={contracts}
                        rowKey="kind"
                        footer={
                            <>
                                <TotalsRow columns={contractColumns} values={contractSums('in')} />
                                <TotalsRow columns={contractColumns} values={contractSums('out')} />
                            </>
                        }
                    />
                </ReportSection>

                {occupancy.kinds.length > 0 && (
                    <ReportSection title={section('occupancy').title} description={`${section('occupancy', onDay).description} ${amountsIn}`} flush>
                        <DataTable columns={unitColumns} rows={occupancy.kinds} rowKey="kind" footer={<TotalsRow columns={unitColumns} values={unitTotals} />} />
                    </ReportSection>
                )}

                {properties.length > 0 && (
                    <ReportSection title={section('properties').title} description={`${section('properties').description} ${amountsIn}`} flush>
                        <DataTable
                            columns={propertyColumns}
                            rows={properties.map((row) => ({ ...row, key: row.id ?? 'elsewhere' }))}
                            rowKey="key"
                            footer={<TotalsRow columns={propertyColumns} values={{ property: total, occupied: `${formatNumber(occupancy.occupied)} / ${formatNumber(occupancy.total)}`, rate: rate(occupancy.occupancyRate), ...moneyTotals }} />}
                        />
                    </ReportSection>
                )}

                {months.length > 1 && (
                    <ReportSection title={section('months').title} description={`${section('months').description} ${amountsIn}`} contentClassName="flex flex-col gap-6 px-0">
                        <div className="px-4 sm:px-5 lg:px-6">
                            <MonthlyAreaChart
                                data={months}
                                series={[
                                    { key: 'in', label: header('received'), color: 'var(--cash-in)', total: money(received) },
                                    { key: 'out', label: header('paidOut'), color: 'var(--cash-out)', total: money(paidOut) },
                                ]}
                                valueFormatter={money}
                            />
                        </div>
                        <DataTable columns={monthColumns} rows={months} rowKey="month" footer={<TotalsRow columns={monthColumns} values={{ month: total, ...moneyTotals }} />} />
                    </ReportSection>
                )}

                <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
                    {figures.map(({ key, items }) => (
                        <ReportSection key={key} {...section(key)} className={cn(figures.length === 1 && 'lg:col-span-2 print:col-span-2')}>
                            <Figures items={items} columns={figures.length === 1 ? 4 : 2} />
                        </ReportSection>
                    ))}
                </div>
                {filters.property !== '' && <p className="text-sm text-muted-foreground print:hidden">{t('reports.summary.propertyNote')}</p>}

                <ReportSection title={section('calculation').title} description={`${section('calculation').description} ${amountsIn}`} flush>
                    <DataTable
                        columns={calculationColumns}
                        rows={calculation}
                        rowKey="key"
                        footer={<TotalsRow columns={calculationColumns} values={{ item: header('profit'), amount: signed(profit), before: before && signed(profitBefore), change: before && change(profit, profitBefore, true, true) }} />}
                    />
                </ReportSection>
            </div>
        </ReportLayout>
    );
}
