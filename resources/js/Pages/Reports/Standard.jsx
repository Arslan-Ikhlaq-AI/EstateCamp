import DataTable from '@/Components/DataTable';
import { CASH_CATEGORIES } from '@/Components/FinanceBadges';
import { usePeriodLabel } from '@/Components/PeriodFilter';
import ReportLayout, { Amount, ReportSection, useAmountFormat } from '@/Components/ReportLayout';
import StatCard from '@/Components/StatCard';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useListQuery } from '@/hooks/use-list-query';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import axios from 'axios';
import { ArrowDownLeftIcon, ArrowUpRightIcon, CalendarRangeIcon, CoinsIcon, InfoIcon, ScaleIcon } from 'lucide-react';
import { STATEMENT_IN, STATEMENT_OUT, StatementMonths, StatementProperties, StatementTable, useStatementLines, useStatementTables } from './Partials/IncomeStatement';
import { DateRange, FilterCard, FiguresHeading, MenuField, NothingFound, PAGE_SIZES, PeriodField, PropertyField, ReportDownload, ReportPages, SearchField, inWords } from './Partials/ReportKit';

const NO_FILTERS = { period: '', property: '' };
const DEFAULTS = { search: '', category: [], perPage: PAGE_SIZES[0], ...NO_FILTERS };
const FACETS = ['category'];
const RELOADED = ['prepared', 'period', 'hasComingMonths', 'facets', 'statement', 'types', 'months', 'properties', 'agreements'];
// Agreements count by the month, and short-term rentals have no end, so days and all time are not offered.
const PERIODS = { presets: ['this_month', 'last_month', 'next_month', 'this_quarter', 'last_quarter', 'this_year', 'last_year'], allowsAll: false };

/** The kinds of money paid on an agreement, and the page each opens. */
const AGREEMENT_ROUTES = { client_payment: 'contracts.show', rental_payment: 'rentals.show', landlord_rent: 'head-leases.show', maintenance_contract: 'amcs.contract' };

/**
 * The standard report: income and expenditure with rent and contracts
 * divided over the months they are for, however they are paid, beside what
 * was really received and paid, then by month, by property and for each
 * agreement.
 */
export default function Standard({ company, ...props }) {
    const { t } = useTranslation();

    if (company === null) {
        return <ReportLayout title={t('reports.standard.title')} description={t('reports.standard.description')} icon={CalendarRangeIcon} company={null} />;
    }

    return <Report company={company} {...props} />;
}

function Report({ company, prepared, period, hasComingMonths, filters, propertyOptions, facets, statement, types, months, properties, agreements, downloadLimit }) {
    const { t, formatCurrency, formatDate, formatNumber, formatPercent } = useTranslation();
    const { full } = usePeriodLabel();
    const amount = useAmountFormat();
    const list = useListQuery({ routeName: 'reports.standard', filters, defaults: DEFAULTS, facetKeys: FACETS, only: RELOADED, resetTo: NO_FILTERS });
    const { query, search, visit, reset, isLoading } = list;

    const title = t('reports.standard.title');
    const currency = company.currency;
    const money = (value) => formatCurrency(value, currency);
    const amountsIn = t('reports.common.amountsIn', { currency });
    const preparedLine = t('reports.common.prepared', { date: formatDate(prepared.date), time: prepared.time, name: prepared.by });
    const isFiltered = search !== '' || query.category.length > 0 || Object.entries(NO_FILTERS).some(([key, value]) => query[key] !== value);
    const kindName = (category) => t(category in AGREEMENT_ROUTES ? `reports.standard.kinds.${category}` : `finance.categories.${category}`);
    const header = (id) => t(`reports.standard.agreements.columns.${id}`);
    const howPaid = (row) => {
        if (row.paymentsPerYear === null) {
            return t('reports.standard.agreements.everyVisit');
        }

        return row.paymentsPerYear === 12 ? t('reports.standard.agreements.everyMonth') : t('reports.standard.agreements.howPaid', { count: row.paymentsPerYear });
    };
    const applied = inWords([
        [t('finance.overview.property.label'), propertyOptions.find((property) => String(property.id) === filters.property)?.name ?? t('finance.overview.property.all')],
        [t('reports.payments.filters.kind'), filters.category.map(kindName).join(', ')],
    ]);
    const how = [t('reports.standard.how.agreements'), t('reports.standard.how.paid'), hasComingMonths && t('reports.standard.comingMonths')].filter(Boolean);

    const report = useStatementLines({
        statement,
        types,
        kindName,
        read: (values) => ({
            amount: values.amount,
            against: values.moved,
            detail: [values.agreements > 0 && t('reports.standard.agreementCount', { count: values.agreements }), values.count > 0 && t('reports.common.payments', { count: values.count })].filter(Boolean).join(' · '),
        }),
    });
    const { received, paidOut, profit } = report;
    const columns = { amount: t('reports.standard.statement.columns.standard'), against: t('reports.standard.statement.columns.moved') };
    const categories = [...STATEMENT_IN, ...STATEMENT_OUT].filter((category) => statement[category] !== undefined);
    const hasSeveralMonths = period.from.slice(0, 7) !== period.to.slice(0, 7);

    const agreementColumns = [
        {
            id: 'party',
            header: header('party'),
            cell: (row) => {
                const { icon: Icon, color } = CASH_CATEGORIES[row.category];

                return (
                    <div className="flex min-w-0 items-center gap-3">
                        <span
                            className="hidden size-9 shrink-0 items-center justify-center rounded-lg xl:flex print:hidden"
                            style={{ color, backgroundColor: `color-mix(in oklab, ${color} 12%, transparent)` }}
                        >
                            <Icon className="size-4" />
                        </span>
                        <div className="flex min-w-0 flex-col">
                            <span dir="auto" className="max-w-52 truncate font-medium 2xl:max-w-72">
                                {row.party ?? '—'}
                            </span>
                            <span className="text-xs text-muted-foreground">{kindName(row.category)}</span>
                        </div>
                    </div>
                );
            },
        },
        {
            id: 'number',
            header: header('number'),
            cell: (row) => (
                <Link href={route(AGREEMENT_ROUTES[row.category], row.id)} className="whitespace-nowrap underline-offset-4 hover:text-brand-ink hover:underline">
                    {row.number}
                </Link>
            ),
        },
        {
            id: 'property',
            header: header('property'),
            cell: (row) => (
                <span dir="auto" title={row.properties.join(', ')} className="block max-w-40 truncate 2xl:max-w-56">
                    {row.properties.join(', ') || '—'}
                </span>
            ),
        },
        { id: 'howPaid', header: header('howPaid'), cell: (row) => <span className="whitespace-nowrap">{howPaid(row)}</span> },
        { id: 'monthly', header: header('monthly'), align: 'end', cell: (row) => <Amount value={row.monthly} /> },
        hasSeveralMonths && { id: 'months', header: header('months'), align: 'end', cell: (row) => <span className="tabular-nums">{formatNumber(row.monthCount)}</span> },
        { id: 'amount', header: header('amount'), align: 'end', cell: (row) => <Amount value={row.amount} className="font-semibold" /> },
    ].filter(Boolean);

    const tables = useStatementTables({ statement: report, columns, months, categories, properties, kindName });
    const load = async () => {
        const { data } = await axios.get(route('reports.standard.download', Object.fromEntries(Object.entries(filters).filter(([key, value]) => key !== 'perPage' && value.length > 0))));

        return tables({
            name: title,
            others: [
                {
                    name: t('reports.standard.agreements.title'),
                    columns: [
                        { header: header('party') },
                        { header: t('reports.payments.columns.kind') },
                        { header: header('number') },
                        { header: header('property') },
                        { header: header('howPaid') },
                        { header: header('monthly'), type: 'amount' },
                        { header: header('months'), type: 'count' },
                        { header: header('amount'), type: 'amount' },
                    ],
                    rows: data.agreements.map((row) => [row.party, kindName(row.category), row.number, row.properties.join(', '), howPaid(row), row.monthly, row.monthCount, row.amount]),
                    inPdf: [
                        Object.assign([t('reports.standard.agreements.title'), '', header('amount'), header('monthly')], { isHeading: true }),
                        ...data.agreements.map((row) => [`${row.party ?? '—'} · ${row.number}`, `${kindName(row.category)} · ${howPaid(row)}`, row.amount, row.monthly]),
                    ],
                },
            ],
        });
    };

    const difference = (line) => {
        const value = line.amount - line.against;

        return Math.abs(value) < 0.005 ? <span className="text-muted-foreground">—</span> : <span dir="ltr" className="text-muted-foreground tabular-nums">{`${value > 0 ? '+' : '−'}${amount(Math.abs(value))}`}</span>;
    };

    return (
        <ReportLayout
            title={title}
            description={t('reports.standard.description')}
            icon={CalendarRangeIcon}
            routeName="reports.standard"
            company={company}
            prepared={prepared}
            period={period}
            actions={
                <ReportDownload
                    fileName={`standard-report-${period.from}_${period.to}`}
                    title={title}
                    company={company}
                    covers={full(period)}
                    preparedLine={preparedLine}
                    notes={[applied, ...how, amountsIn]}
                    figures={[
                        { label: t('reports.standard.stats.income'), value: money(received.amount) },
                        { label: t('reports.standard.stats.expenditure'), value: money(paidOut.amount) },
                        { label: t('reports.standard.stats.profit'), value: money(profit.amount) },
                        { label: t('reports.standard.stats.actual'), value: money(profit.against) },
                    ]}
                    rowCount={report.isEmpty ? 0 : Math.max(1, agreements.total)}
                    limit={downloadLimit}
                    load={load}
                />
            }
            toolbar={
                <FilterCard isFiltered={isFiltered} onReset={reset} isFour>
                    <PeriodField period={period} onChange={(value) => visit({ period: value })} {...PERIODS} />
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
                <Alert>
                    <InfoIcon />
                    <AlertTitle>{t('reports.standard.howTitle')}</AlertTitle>
                    <AlertDescription className="[&_p:not(:last-child)]:mb-1">
                        {how.map((line) => (
                            <p key={line}>{line}</p>
                        ))}
                    </AlertDescription>
                </Alert>

                <section aria-labelledby="standard-figures" className="flex flex-col gap-4">
                    <FiguresHeading id="standard-figures" title={t('reports.kit.overallSummary')} covers={full(period)} preparedLine={preparedLine} />
                    <div className="grid gap-3 min-[430px]:grid-cols-2 sm:gap-4 xl:grid-cols-4 print:grid-cols-4">
                        <StatCard icon={ArrowDownLeftIcon} tone="success" label={t('reports.standard.stats.income')} value={money(received.amount)} detail={t('reports.standard.stats.incomeDetail', { amount: money(received.against) })} />
                        <StatCard icon={ArrowUpRightIcon} tone="gold" label={t('reports.standard.stats.expenditure')} value={money(paidOut.amount)} detail={t('reports.standard.stats.expenditureDetail', { amount: money(paidOut.against) })} />
                        <StatCard
                            icon={ScaleIcon}
                            tone={profit.amount < 0 ? 'danger' : 'primary'}
                            label={t('reports.standard.stats.profit')}
                            value={money(profit.amount)}
                            detail={
                                profit.amount < 0
                                    ? t('reports.statement.loss')
                                    : received.amount > 0
                                      ? t('reports.statement.margin', { rate: formatPercent((profit.amount / received.amount) * 100) })
                                      : t('reports.statement.noIncome')
                            }
                        />
                        <StatCard icon={CoinsIcon} tone="violet" label={t('reports.standard.stats.actual')} value={money(profit.against)} detail={t('reports.standard.stats.actualDetail')} />
                    </div>
                </section>

                <ReportSection title={t('reports.standard.statement.title')} description={`${t('reports.standard.statement.description')} ${amountsIn}`} flush>
                    <StatementTable statement={report} columns={columns} extra={{ header: t('reports.standard.statement.columns.difference'), cell: difference }} />
                </ReportSection>

                <ReportSection title={t('reports.standard.agreements.title')} description={`${t('reports.standard.agreements.description')} ${amountsIn}`} flush>
                    <div className="max-w-md px-4 pb-4 sm:px-5 lg:px-6 print:hidden">
                        <SearchField id="standard-search" list={list} placeholder={t('reports.standard.agreements.searchPlaceholder')} />
                    </div>
                    {agreements.data.length > 0 ? (
                        <>
                            <DataTable columns={agreementColumns} rows={agreements.data} rowKey="key" />
                            <ReportPages paginator={agreements} list={list} />
                        </>
                    ) : (
                        <div className="px-4 sm:px-5 lg:px-6">
                            <NothingFound onReset={reset}>{t('reports.standard.agreements.empty')}</NothingFound>
                        </div>
                    )}
                </ReportSection>

                <StatementMonths months={months} categories={categories} kindName={kindName} amountsIn={amountsIn} money={money} />

                {properties.length > 0 && <StatementProperties properties={properties} amountsIn={amountsIn} />}
            </div>
        </ReportLayout>
    );
}
