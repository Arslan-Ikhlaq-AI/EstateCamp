import DataTable, { TotalsRow } from '@/Components/DataTable';
import { CASH_CATEGORIES } from '@/Components/FinanceBadges';
import { usePeriodLabel } from '@/Components/PeriodFilter';
import { MonthlyAreaChart } from '@/Components/ReportCharts';
import ReportLayout, { Amount, ReportEmpty, ReportSection } from '@/Components/ReportLayout';
import { useCalendarFormat } from '@/Components/StaffBadges';
import StatCard from '@/Components/StatCard';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { useListQuery } from '@/hooks/use-list-query';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import axios from 'axios';
import { ArrowDownLeftIcon, ArrowUpRightIcon, InfoIcon, PercentIcon, ReceiptIcon, ScaleIcon } from 'lucide-react';
import { VAT_KINDS, useVatColumns, useVatPeriod } from '../Vat/Partials/vatRecords';
import { DateRange, FilterCard, FiguresHeading, NothingFound, PAGE_SIZES, PeriodField, PropertyField, ReportDownload, ReportPages, SearchField, headingLine, inWords } from './Partials/ReportKit';

const NO_FILTERS = { period: '', property: '' };
const DEFAULTS = { search: '', perPage: PAGE_SIZES[0], ...NO_FILTERS };
const RELOADED = ['prepared', 'period', 'figures', 'months', 'years', 'expenses', 'vatByKind', 'entries'];
// A tax report is for a period with a first and last day, so all time is not offered.
const PERIODS = { presets: ['this_month', 'last_month', 'this_quarter', 'last_quarter', 'this_year', 'last_year'], allowsAll: false };
const FIGURES = ['in', 'out', 'net', 'expenses'];

const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);

/**
 * VAT and expenses together, for filing the tax: the VAT collected, the VAT
 * paid to landlords and what was spent in a period, by month, by year and
 * by kind, then every VAT record.
 */
export default function Vat({ company, ...props }) {
    const { t } = useTranslation();

    if (company === null) {
        return <ReportLayout title={t('vat.report.title')} description={t('vat.report.description')} icon={PercentIcon} company={null} />;
    }

    return <Report company={company} {...props} />;
}

/** An icon on its kind's colour, beside the kind's name. */
function KindCell({ icon: Icon, color, label }) {
    return (
        <span className="flex items-center gap-3 font-medium">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg print:hidden" style={{ color, backgroundColor: `color-mix(in oklab, ${color} 12%, transparent)` }}>
                <Icon className="size-4" />
            </span>
            {label}
        </span>
    );
}

function Report({ company, prepared, period, filters, propertyOptions, figures, hasSalaries, months, years, expenses, vatByKind, entries, downloadLimit }) {
    const { t, formatCurrency, formatDate, formatMoney, formatNumber } = useTranslation();
    const { full } = usePeriodLabel();
    const { formatMonth } = useCalendarFormat();
    const entryColumns = useVatColumns();
    const vatPeriod = useVatPeriod();
    const list = useListQuery({ routeName: 'reports.vat', filters, defaults: DEFAULTS, facetKeys: [], only: RELOADED, resetTo: NO_FILTERS });
    const { query, search, visit, reset, isLoading } = list;

    const title = t('vat.report.title');
    const currency = company.currency;
    const money = (value) => formatCurrency(value, currency);
    const amountsIn = t('reports.common.amountsIn', { currency });
    const preparedLine = t('reports.common.prepared', { date: formatDate(prepared.date), time: prepared.time, name: prepared.by });
    const isFiltered = search !== '' || Object.entries(NO_FILTERS).some(([key, value]) => query[key] !== value);
    const isEmpty = entries.total === 0 && expenses.length === 0 && search === '';
    const expenseName = (category) => t(`finance.categories.${category}`);
    const applied = inWords([[t('finance.overview.property.label'), propertyOptions.find((property) => String(property.id) === filters.property)?.name ?? t('finance.overview.property.all')]]);
    const notes = [
        figures.inToCome > 0 && t('vat.report.inToCome', { amount: formatMoney(figures.inToCome, currency) }),
        figures.outToCome > 0 && t('vat.report.outToCome', { amount: formatMoney(figures.outToCome, currency) }),
        !hasSalaries && t('vat.report.noSalaries'),
    ].filter(Boolean);

    const timeColumns = (header, name) => [
        { id: 'time', header, cell: (row) => <span className="font-medium whitespace-nowrap">{name(row.time)}</span> },
        ...FIGURES.map((figure) => ({ id: figure, header: t(`vat.figures.${figure}`), align: 'end', cell: (row) => <Amount value={row[figure]} className={figure === 'net' ? 'font-semibold' : undefined} /> })),
    ];
    const monthColumns = timeColumns(t('vat.report.columns.month'), formatMonth);
    const totals = Object.fromEntries(FIGURES.map((figure) => [figure, figures[figure]]));
    const amounts = (row) => FIGURES.map((figure) => row[figure]);

    const load = async () => {
        const { data } = await axios.get(route('reports.vat.download', Object.fromEntries(Object.entries(filters).filter(([key, value]) => key !== 'perPage' && value.length > 0))));

        return [
            {
                name: t('vat.report.months.title'),
                columns: [{ header: t('vat.report.columns.month'), width: 32 }, ...FIGURES.map((figure) => ({ header: t(`vat.figures.${figure}`), width: 17, type: 'amount' }))],
                rows: months.map((row) => [formatMonth(row.time), ...amounts(row)]),
                totals: [t('reports.common.total'), ...amounts(totals)],
            },
            {
                name: t('vat.report.expenses.title'),
                columns: [{ header: t('vat.report.columns.expense') }, { header: t('vat.report.columns.payments'), type: 'count' }, { header: t('vat.figures.expenses'), type: 'amount' }],
                rows: expenses.map((row) => [expenseName(row.category), row.count, row.amount]),
                totals: [t('reports.common.total'), sum(expenses, 'count'), figures.expenses],
                inPdf: [headingLine(t('vat.report.expenses.title')), ...expenses.map((row) => [expenseName(row.category), null, null, null, row.amount])],
            },
            {
                name: t('vat.report.records.title'),
                columns: [
                    { header: t('vat.columns.settledOn'), type: 'date' },
                    { header: t('vat.columns.direction') },
                    { header: t('vat.filters.kind') },
                    { header: t('vat.columns.party') },
                    { header: t('vat.columns.number') },
                    { header: t('vat.columns.property') },
                    { header: t('vat.columns.period') },
                    { header: t('vat.columns.base'), type: 'amount' },
                    { header: t('vat.columns.amount'), type: 'amount' },
                ],
                rows: data.entries.map((entry) => [entry.settledOn, t(`vat.directions.${entry.direction}`), t(`vat.kinds.${entry.kind}`), entry.party, entry.number, entry.property?.name, vatPeriod(entry), entry.base, entry.amount]),
                inPdf: [
                    headingLine(t('vat.report.records.title')),
                    ...data.entries.map((entry) => [
                        [formatDate(entry.settledOn), entry.party, entry.number].filter(Boolean).join(' · '),
                        entry.direction === 'in' ? entry.amount : null,
                        entry.direction === 'out' ? entry.amount : null,
                    ]),
                    [t('reports.common.total'), ...amounts(totals)],
                ],
            },
        ];
    };

    return (
        <ReportLayout
            title={title}
            description={t('vat.report.description')}
            icon={PercentIcon}
            routeName="reports.vat"
            company={company}
            prepared={prepared}
            period={period}
            actions={
                <ReportDownload
                    fileName={`vat-and-expenses-${period.from}_${period.to}`}
                    title={title}
                    company={company}
                    covers={full(period)}
                    preparedLine={preparedLine}
                    notes={[applied, ...notes, amountsIn]}
                    figures={FIGURES.map((figure) => ({ label: t(`vat.figures.${figure}`), value: money(figures[figure]) }))}
                    rowCount={isEmpty ? 0 : Math.max(1, entries.total)}
                    limit={downloadLimit}
                    load={load}
                />
            }
            toolbar={
                <FilterCard isFiltered={isFiltered} onReset={reset}>
                    <PeriodField period={period} onChange={(value) => visit({ period: value })} {...PERIODS} />
                    <DateRange period={period} onChange={(value) => visit({ period: value })} />
                    <PropertyField properties={propertyOptions} chosen={query.property} onChange={(property) => visit({ property })} />
                </FilterCard>
            }
        >
            <p className="hidden text-sm print:block">{applied}</p>

            <div aria-busy={isLoading} className={cn('flex flex-col gap-6 transition-opacity lg:gap-8', isLoading && 'opacity-60')}>
                <section aria-labelledby="vat-figures" className="flex flex-col gap-4">
                    <FiguresHeading id="vat-figures" title={t('reports.kit.overallSummary')} covers={full(period)} preparedLine={preparedLine} />
                    <div className="grid gap-3 min-[430px]:grid-cols-2 sm:gap-4 xl:grid-cols-4 print:grid-cols-4">
                        <StatCard icon={ArrowDownLeftIcon} tone="success" label={t('vat.figures.in')} value={money(figures.in)} detail={t('vat.figures.inDetail')} />
                        <StatCard icon={ArrowUpRightIcon} tone="gold" label={t('vat.figures.out')} value={money(figures.out)} detail={t('vat.figures.outDetail')} />
                        <StatCard icon={ScaleIcon} label={t('vat.figures.net')} value={money(figures.net)} detail={t('vat.figures.netDetail')} />
                        <StatCard icon={ReceiptIcon} tone="violet" label={t('vat.figures.expenses')} value={money(figures.expenses)} detail={t('vat.figures.expensesDetail')} />
                    </div>
                </section>

                {notes.length > 0 && (
                    <Alert>
                        <InfoIcon />
                        <AlertDescription className="[&_p:not(:last-child)]:mb-1">
                            {notes.map((note) => (
                                <p key={note}>{note}</p>
                            ))}
                        </AlertDescription>
                    </Alert>
                )}

                <ReportSection title={t('vat.report.months.title')} description={`${t('vat.report.months.description')} ${amountsIn}`} flush>
                    <div className="flex flex-col gap-6">
                        {months.length > 1 && (
                            <div className="px-4 sm:px-5 lg:px-6">
                                <MonthlyAreaChart
                                    data={months.map((row) => ({ month: row.time, in: row.in, out: row.out }))}
                                    series={[
                                        { key: 'in', label: t('vat.figures.in'), color: 'var(--cash-in)', total: money(figures.in) },
                                        { key: 'out', label: t('vat.figures.out'), color: 'var(--cash-out)', total: money(figures.out) },
                                    ]}
                                    valueFormatter={money}
                                />
                            </div>
                        )}
                        <DataTable
                            columns={monthColumns}
                            rows={months}
                            rowKey="time"
                            footer={
                                <TotalsRow
                                    columns={monthColumns}
                                    values={{ time: t('reports.common.total'), ...Object.fromEntries(FIGURES.map((figure) => [figure, <Amount key={figure} value={figures[figure]} />])) }}
                                />
                            }
                        />
                    </div>
                </ReportSection>

                {years.length > 0 && (
                    <ReportSection title={t('vat.report.years.title')} description={`${t('vat.report.years.description')} ${amountsIn}`} flush>
                        <DataTable columns={timeColumns(t('vat.report.columns.year'), (year) => year)} rows={years} rowKey="time" />
                    </ReportSection>
                )}

                <div className="grid items-start gap-6 xl:grid-cols-2 lg:gap-8">
                    <ReportSection title={t('vat.report.kinds.title')} description={`${t('vat.report.kinds.description')} ${amountsIn}`} flush>
                        {vatByKind.length > 0 ? (
                            <DataTable
                                columns={[
                                    {
                                        id: 'kind',
                                        header: t('vat.filters.kind'),
                                        cell: (row) => <KindCell icon={VAT_KINDS[row.kind].icon} color={row.direction === 'in' ? 'var(--cash-in)' : 'var(--cash-out)'} label={t(`vat.kinds.${row.kind}`)} />,
                                    },
                                    { id: 'direction', header: t('vat.columns.direction'), cell: (row) => t(`vat.directions.${row.direction}`) },
                                    { id: 'base', header: t('vat.columns.base'), align: 'end', cell: (row) => <Amount value={row.base} /> },
                                    { id: 'amount', header: t('vat.columns.amount'), align: 'end', cell: (row) => <Amount value={row.amount} className="font-semibold" /> },
                                ]}
                                rows={vatByKind}
                                rowKey="kind"
                            />
                        ) : (
                            <div className="px-4 sm:px-5 lg:px-6">
                                <ReportEmpty>{t('vat.report.kinds.empty')}</ReportEmpty>
                            </div>
                        )}
                    </ReportSection>

                    <ReportSection title={t('vat.report.expenses.title')} description={`${t('vat.report.expenses.description')} ${amountsIn}`} flush>
                        {expenses.length > 0 ? (
                            <DataTable
                                columns={[
                                    {
                                        id: 'category',
                                        header: t('vat.report.columns.expense'),
                                        cell: (row) => <KindCell icon={CASH_CATEGORIES[row.category].icon} color={CASH_CATEGORIES[row.category].color} label={expenseName(row.category)} />,
                                    },
                                    { id: 'count', header: t('vat.report.columns.payments'), align: 'end', cell: (row) => <span className="tabular-nums">{formatNumber(row.count)}</span> },
                                    { id: 'amount', header: t('leasing.common.amount'), align: 'end', cell: (row) => <Amount value={row.amount} className="font-semibold" /> },
                                ]}
                                rows={expenses}
                                rowKey="category"
                            />
                        ) : (
                            <div className="px-4 sm:px-5 lg:px-6">
                                <ReportEmpty>{t('vat.report.expenses.empty')}</ReportEmpty>
                            </div>
                        )}
                    </ReportSection>
                </div>

                <ReportSection title={t('vat.report.records.title')} description={`${t('vat.report.records.description')} ${amountsIn}`} flush>
                    <div className="max-w-md px-4 pb-4 sm:px-5 lg:px-6 print:hidden">
                        <SearchField id="vat-search" list={list} placeholder={t('vat.list.searchPlaceholder')} />
                    </div>
                    {entries.data.length > 0 ? (
                        <>
                            <DataTable columns={entryColumns} rows={entries.data} />
                            <ReportPages paginator={entries} list={list} />
                        </>
                    ) : (
                        <div className="px-4 sm:px-5 lg:px-6">
                            <NothingFound onReset={reset}>{t('vat.report.records.empty')}</NothingFound>
                        </div>
                    )}
                </ReportSection>
            </div>
        </ReportLayout>
    );
}
