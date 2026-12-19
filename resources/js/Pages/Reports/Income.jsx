import ChangeBadge from '@/Components/ChangeBadge';
import DataTable from '@/Components/DataTable';
import { CASH_CATEGORIES, METHOD_ICONS } from '@/Components/FinanceBadges';
import { usePeriodLabel } from '@/Components/PeriodFilter';
import ReportLayout, { Amount, Figures, ReportEmpty, ReportSection, ShareBar } from '@/Components/ReportLayout';
import StatCard from '@/Components/StatCard';
import { Button } from '@/components/ui/button';
import { useCan } from '@/hooks/use-can';
import { useListQuery } from '@/hooks/use-list-query';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { ArrowDownLeftIcon, ArrowUpRightIcon, HandCoinsIcon, ReceiptTextIcon, ScaleIcon, ZapIcon } from 'lucide-react';
import { STATEMENT_IN, STATEMENT_OUT, StatementMonths, StatementProperties, StatementTable, useStatementLines, useStatementTables } from './Partials/IncomeStatement';
import { ButtonsField, DateRange, FilterCard, FiguresHeading, MenuField, PeriodField, PropertyField, ReportDownload, inWords } from './Partials/ReportKit';

const NO_FILTERS = { period: '', property: '' };
const DEFAULTS = { search: '', category: [], method: [], ...NO_FILTERS };
const FACETS = ['category', 'method'];
const RELOADED = ['prepared', 'period', 'previousPeriod', 'facets', 'statement', 'previousStatement', 'types', 'months', 'methods', 'payers', 'payees', 'properties', 'invoiced'];

/**
 * Who paid the company the most, or was paid the most, in the period.
 */
function Parties({ title, description, parties, color, emptyLabel }) {
    const { t, formatNumber } = useTranslation();
    const top = parties[0]?.amount ?? 0;
    const header = (id) => t(`reports.income.parties.columns.${id}`);
    const columns = [
        {
            id: 'party',
            header: header('party'),
            cell: (row) => (
                <div className="flex min-w-0 flex-col gap-1.5">
                    <span dir="auto" className="truncate font-medium">
                        {row.party}
                    </span>
                    <ShareBar value={row.amount} max={top} color={color} className="max-w-48" />
                </div>
            ),
        },
        { id: 'count', header: header('payments'), align: 'end', cell: (row) => <span className="tabular-nums">{formatNumber(row.count)}</span> },
        { id: 'amount', header: header('amount'), align: 'end', cell: (row) => <Amount value={row.amount} className="font-semibold" /> },
    ];

    return (
        <ReportSection title={title} description={description} flush={parties.length > 0}>
            {parties.length > 0 ? <DataTable columns={columns} rows={parties} rowKey="party" /> : <ReportEmpty>{emptyLabel}</ReportEmpty>}
        </ReportSection>
    );
}

/**
 * The income and expenditure report: the money received and paid for the
 * dates chosen, with every bill and expense by type, down to the profit,
 * then by month and property, how it was paid, who paid and was paid the
 * most, and what was invoiced.
 */
export default function Income({ company, ...props }) {
    const { t } = useTranslation();

    if (company === null) {
        return <ReportLayout title={t('reports.income.title')} description={t('reports.income.description')} icon={ScaleIcon} company={null} />;
    }

    return <Report company={company} {...props} />;
}

function Report({ company, prepared, period, previousPeriod, filters, propertyOptions, facets, statement, previousStatement, types, months, methods, payers, payees, properties, invoiced }) {
    const { t, formatCurrency, formatDate, formatNumber, formatPercent } = useTranslation();
    const { full, range } = usePeriodLabel();
    const can = useCan();
    const list = useListQuery({ routeName: 'reports.income', filters, defaults: DEFAULTS, facetKeys: FACETS, only: RELOADED, resetTo: NO_FILTERS });
    const { query, visit, reset, isLoading } = list;

    const title = t('reports.income.title');
    const currency = company.currency;
    const money = (value) => formatCurrency(value, currency);
    const amountsIn = t('reports.common.amountsIn', { currency });
    const preparedLine = t('reports.common.prepared', { date: formatDate(prepared.date), time: prepared.time, name: prepared.by });
    const previousLabel = previousPeriod ? range(previousPeriod) : null;
    const covers = [full(period), previousLabel && t('reports.common.comparedWith', { period: previousLabel })].filter(Boolean).join(' · ');
    const isFiltered = FACETS.some((key) => query[key].length > 0) || Object.entries(NO_FILTERS).some(([key, value]) => query[key] !== value);
    const kindName = (category) => t(`finance.categories.${category}`);
    const methodName = (method) => (method ? t(`leasing.methods.${method}`) : t('reports.payments.noMethod'));
    const applied = inWords([
        [t('finance.overview.property.label'), propertyOptions.find((property) => String(property.id) === filters.property)?.name ?? t('finance.overview.property.all')],
        [t('reports.payments.filters.kind'), filters.category.map(kindName).join(', ')],
        [t('reports.payments.filters.method'), filters.method.map(methodName).join(', ')],
    ]);

    // A kind's figures beside the period before; a type carries its own `before`.
    const report = useStatementLines({
        statement,
        types,
        kindName,
        read: (values, category) => ({
            amount: values.amount,
            against: previousStatement ? (values.before ?? previousStatement[category].amount) : undefined,
            detail: values.count > 0 ? t('reports.common.payments', { count: values.count }) : '',
        }),
    });
    const { received, paidOut, profit } = report;
    const columns = { amount: t('reports.income.statement.columns.current'), against: previousStatement ? t('reports.income.statement.columns.previous') : undefined };
    const change = (current, previous, isGoodWhenUp = true, compact = false) =>
        previousStatement && <ChangeBadge current={current} previous={previous} isGoodWhenUp={isGoodWhenUp} previousLabel={previousLabel} compact={compact} />;
    const countOf = (side) => side.reduce((total, category) => total + (statement[category]?.count ?? 0), 0);
    const categories = [...STATEMENT_IN, ...STATEMENT_OUT].filter((category) => statement[category] !== undefined);
    const bills = statement.bill?.amount ?? 0;

    // Money with no method recorded is what the methods leave over.
    const unrecorded = (direction, total) => Math.round((total - Object.values(methods[direction]).reduce((sum, value) => sum + value, 0)) * 100) / 100;
    const methodRows = [
        ...Object.keys(methods.in).map((method) => ({ key: method, method, in: methods.in[method], out: methods.out[method] })),
        { key: 'none', method: null, in: unrecorded('in', received.amount), out: unrecorded('out', paidOut.amount) },
    ].filter((row) => Math.abs(row.in) >= 0.05 || Math.abs(row.out) >= 0.05);
    const methodColumns = [
        {
            id: 'method',
            header: t('reports.income.methods.columns.method'),
            cell: (row) => {
                const Icon = METHOD_ICONS[row.method] ?? HandCoinsIcon;

                return (
                    <span className="flex items-center gap-2 font-medium">
                        <Icon className="size-4 text-muted-foreground" />
                        {methodName(row.method)}
                    </span>
                );
            },
        },
        ...[
            { id: 'in', total: received.amount },
            { id: 'out', total: paidOut.amount },
        ].map(({ id, total }) => ({
            id,
            header: t(`reports.income.methods.columns.${id}`),
            align: 'end',
            cell: (row) => (
                <div className="flex flex-col items-end">
                    <Amount value={row[id]} className="font-medium" />
                    {row[id] !== 0 && total > 0 && <span className="text-xs text-muted-foreground tabular-nums">{formatPercent((row[id] / total) * 100)}</span>}
                </div>
            ),
        })),
    ];

    const tables = useStatementTables({ statement: report, columns, months, categories, properties, kindName });
    const load = async () => {
        const partyColumns = [{ header: t('reports.income.parties.columns.party') }, { header: t('reports.income.parties.columns.payments'), type: 'count' }, { header: t('reports.income.parties.columns.amount'), type: 'amount' }];
        const partyTable = (name, parties) => ({ name, columns: partyColumns, rows: parties.map((row) => [row.party, row.count, row.amount]) });

        return [
            ...tables({ name: title }),
            {
                name: t('reports.income.methods.title'),
                columns: [{ header: t('reports.income.methods.columns.method') }, ...['in', 'out'].map((id) => ({ header: t(`reports.income.methods.columns.${id}`), type: 'amount' }))],
                rows: methodRows.map((row) => [methodName(row.method), row.in, row.out]),
                totals: [t('reports.common.total'), received.amount, paidOut.amount],
            },
            partyTable(t('reports.income.parties.payersTitle'), payers),
            partyTable(t('reports.income.parties.payeesTitle'), payees),
        ];
    };

    return (
        <ReportLayout
            title={title}
            description={t('reports.income.description')}
            icon={ScaleIcon}
            routeName="reports.income"
            company={company}
            prepared={prepared}
            period={period}
            actions={
                <ReportDownload
                    fileName={`income-and-expenditure-${period.from ? `${period.from}_${period.to}` : 'all-time'}`}
                    title={title}
                    company={company}
                    covers={full(period)}
                    preparedLine={preparedLine}
                    notes={[applied, amountsIn]}
                    figures={[
                        { label: t('reports.income.stats.received'), value: money(received.amount) },
                        { label: t('reports.income.stats.paidOut'), value: money(paidOut.amount) },
                        { label: t('reports.statement.profit'), value: money(profit.amount) },
                        { label: t('reports.income.stats.bills'), value: money(bills) },
                    ]}
                    rowCount={report.isEmpty ? 0 : 1}
                    load={load}
                />
            }
            toolbar={
                <FilterCard
                    isFiltered={isFiltered}
                    onReset={reset}
                    isFour
                    choices={
                        <ButtonsField
                            label={t('reports.payments.filters.method')}
                            options={facets.method
                                .filter((option) => option.value !== 'deposit' || option.count > 0 || query.method.includes('deposit'))
                                .map((option) => ({ ...option, label: methodName(option.value), icon: METHOD_ICONS[option.value] }))}
                            selected={query.method}
                            onChange={(method) => visit({ method })}
                        />
                    }
                >
                    <PeriodField period={period} onChange={(value) => visit({ period: value })} />
                    <DateRange period={period} onChange={(value) => visit({ period: value })} />
                    <PropertyField properties={propertyOptions} chosen={query.property} onChange={(property) => visit({ property })} />
                    <MenuField
                        label={t('reports.payments.filters.kind')}
                        anyLabel={t('reports.payments.filters.anyKind')}
                        options={facets.category.map((option) => ({ ...option, label: kindName(option.value), icon: CASH_CATEGORIES[option.value].icon }))}
                        selected={query.category}
                        onChange={(category) => visit({ category })}
                    />
                </FilterCard>
            }
        >
            <p className="hidden text-sm print:block">{applied}</p>

            <div aria-busy={isLoading} className={cn('flex flex-col gap-6 transition-opacity lg:gap-8', isLoading && 'opacity-60')}>
                <section aria-labelledby="income-figures" className="flex flex-col gap-4">
                    <FiguresHeading id="income-figures" title={t('reports.income.covers')} covers={covers} preparedLine={preparedLine} />
                    <div className="grid gap-3 min-[430px]:grid-cols-2 sm:gap-4 xl:grid-cols-4 print:grid-cols-4">
                        <StatCard
                            icon={ArrowDownLeftIcon}
                            tone="success"
                            label={t('reports.income.stats.received')}
                            value={money(received.amount)}
                            detail={t('reports.common.payments', { count: countOf(STATEMENT_IN) })}
                            badge={change(received.amount, received.against)}
                        />
                        <StatCard
                            icon={ArrowUpRightIcon}
                            tone="gold"
                            label={t('reports.income.stats.paidOut')}
                            value={money(paidOut.amount)}
                            detail={t('reports.common.payments', { count: countOf(STATEMENT_OUT) })}
                            badge={change(paidOut.amount, paidOut.against, false)}
                        />
                        <StatCard
                            icon={ScaleIcon}
                            tone={profit.amount < 0 ? 'danger' : 'primary'}
                            label={t('reports.statement.profit')}
                            value={money(profit.amount)}
                            detail={
                                profit.amount < 0
                                    ? t('reports.statement.loss')
                                    : received.amount > 0
                                      ? t('reports.statement.margin', { rate: formatPercent((profit.amount / received.amount) * 100) })
                                      : t('reports.statement.noIncome')
                            }
                            badge={change(profit.amount, profit.against)}
                        />
                        <StatCard
                            icon={ZapIcon}
                            tone="violet"
                            label={t('reports.income.stats.bills')}
                            value={money(bills)}
                            detail={t('reports.income.stats.billsDetail', { rate: formatPercent(paidOut.amount > 0 ? (bills / paidOut.amount) * 100 : 0) })}
                            badge={change(bills, previousStatement?.bill?.amount ?? 0, false)}
                        />
                    </div>
                </section>

                <ReportSection
                    title={t('reports.income.statement.title')}
                    description={`${t('reports.income.statement.description')} ${amountsIn}`}
                    action={
                        can('report_payments.view') && (
                            <Button
                                variant="outline"
                                size="sm"
                                nativeButton={false}
                                render={<Link href={route('reports.payments', Object.fromEntries(Object.entries({ period: filters.period, property: filters.property, method: filters.method }).filter(([, value]) => value.length > 0)))} />}
                            >
                                <ReceiptTextIcon data-icon="inline-start" />
                                <span className="max-sm:sr-only">{t('reports.income.statement.seeAll')}</span>
                            </Button>
                        )
                    }
                    flush
                >
                    <StatementTable
                        statement={report}
                        columns={columns}
                        extra={
                            previousStatement
                                ? { header: t('reports.income.statement.columns.change'), cell: (line) => change(line.amount, line.against, line.side === 'in', true) }
                                : undefined
                        }
                    />
                </ReportSection>

                <StatementMonths months={months} categories={categories} kindName={kindName} amountsIn={amountsIn} money={money} />

                {properties.length > 0 && <StatementProperties properties={properties} amountsIn={amountsIn} />}

                <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
                    <ReportSection title={t('reports.income.methods.title')} description={t('reports.income.methods.description')} flush={methodRows.length > 0} className={cn(!invoiced && 'lg:col-span-2 print:col-span-2')}>
                        {methodRows.length > 0 ? <DataTable columns={methodColumns} rows={methodRows} rowKey="key" /> : <ReportEmpty>{t('reports.statement.empty')}</ReportEmpty>}
                    </ReportSection>
                    {invoiced && (
                        <ReportSection title={t('reports.income.invoicing.title')} description={t('reports.income.invoicing.description')}>
                            <Figures
                                columns={2}
                                items={[
                                    { label: t('reports.income.invoicing.invoices'), value: formatNumber(invoiced.count) },
                                    { label: t('reports.income.invoicing.subtotal'), value: money(invoiced.subtotal) },
                                    { label: t('reports.income.invoicing.vat'), value: money(invoiced.vat) },
                                    { label: t('reports.income.invoicing.total'), value: money(invoiced.total) },
                                ]}
                            />
                        </ReportSection>
                    )}
                </div>

                <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
                    <Parties title={t('reports.income.parties.payersTitle')} description={t('reports.income.parties.payersDescription')} parties={payers} color="var(--cash-in)" emptyLabel={t('reports.income.parties.emptyIn')} />
                    <Parties title={t('reports.income.parties.payeesTitle')} description={t('reports.income.parties.payeesDescription')} parties={payees} color="var(--cash-out)" emptyLabel={t('reports.income.parties.emptyOut')} />
                </div>
            </div>
        </ReportLayout>
    );
}
