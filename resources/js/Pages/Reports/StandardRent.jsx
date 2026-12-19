import DataTable, { TotalsRow } from '@/Components/DataTable';
import ListPagination from '@/Components/ListPagination';
import { usePeriodLabel } from '@/Components/PeriodFilter';
import ReportLayout, { Amount, ReportEmpty, ReportSection, useAmountFormat } from '@/Components/ReportLayout';
import { useCalendarFormat } from '@/Components/StaffBadges';
import { useListQuery } from '@/hooks/use-list-query';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { CalendarRangeIcon } from 'lucide-react';
import { agreementHref, DEFAULTS, DownloadMenu, KindBadge, NO_FILTERS, PAGE_SIZES, RentFilters, RentTotals, useAppliedFilters } from './Partials/RentReport';

const ROUTES = { in: 'reports.standard_rent', out: 'reports.standard_landlord_rent' };
const RELOADED = ['prepared', 'period', 'totals', 'months', 'agreements'];
// Rent is by the month, and short-term rentals have no end, so days and all time are not offered.
const PERIODS = { presets: ['this_month', 'last_month', 'this_quarter', 'last_quarter', 'this_year', 'last_year'], allowsAll: false };

/**
 * Rent spread evenly over the months it is for, however it is paid: what
 * tenants' agreements come to each month (`flow` in) or the landlords'
 * leases (out).
 */
export default function StandardRent({ company, flow, ...props }) {
    const { t } = useTranslation();

    if (company === null) {
        return <ReportLayout title={t(`reports.rent.standard.${flow}.title`)} description={t(`reports.rent.standard.${flow}.description`)} icon={CalendarRangeIcon} company={null} />;
    }

    // Both directions are this one page, so moving between them starts afresh.
    return <Report key={flow} company={company} flow={flow} {...props} />;
}

function Report({ flow, company, prepared, period, filters, properties, totals, months, agreements, downloadLimit }) {
    const { t, formatCurrency, formatDate, formatNumber } = useTranslation();
    const { full } = usePeriodLabel();
    const { formatMonth } = useCalendarFormat();
    const amount = useAmountFormat();
    const list = useListQuery({ routeName: ROUTES[flow], filters, defaults: DEFAULTS, facetKeys: [], only: RELOADED, resetTo: NO_FILTERS });
    const applied = useAppliedFilters({ filters, properties });

    const title = t(`reports.rent.standard.${flow}.title`);
    const description = t(`reports.rent.standard.${flow}.description`);
    const totalLabel = t(`reports.rent.standard.${flow}.total`);
    const total = t('reports.common.total');
    const amountsIn = t('reports.common.amountsIn', { currency: company.currency });
    const preparedLine = t('reports.common.prepared', { date: formatDate(prepared.date), time: prepared.time, name: prepared.by });
    const count = (number) => t('reports.rent.agreements', { count: number });
    const hasSeveralMonths = months.length > 1;
    const howPaid = (row) => (row.paymentsPerYear === 12 ? t('reports.rent.everyMonth') : t('reports.rent.timesAYear', { count: row.paymentsPerYear }));

    const header = {
        party: t(`reports.rent.columns.party.${flow}`),
        kind: t('reports.rent.columns.kind'),
        agreement: t(`reports.rent.columns.agreement.${flow}`),
        property: t('reports.common.columns.property'),
        howPaid: t('reports.rent.columns.howPaid'),
        monthlyRent: t('reports.rent.columns.monthlyRent'),
        months: t('reports.rent.columns.months'),
        amount: t('reports.rent.columns.rent'),
    };

    const columns = [
        {
            id: 'party',
            header: header.party,
            cell: (row) => (
                <span dir="auto" className="block max-w-52 truncate font-medium 2xl:max-w-72">
                    {row.party ?? '—'}
                </span>
            ),
        },
        flow === 'in' && { id: 'kind', header: header.kind, cell: (row) => <KindBadge kind={row.kind} /> },
        {
            id: 'agreement',
            header: header.agreement,
            cell: (row) => (
                <Link href={agreementHref(row)} className="whitespace-nowrap underline-offset-4 hover:text-brand-ink hover:underline">
                    {row.agreement}
                </Link>
            ),
        },
        {
            id: 'property',
            header: header.property,
            cell: (row) => (
                <span dir="auto" title={row.properties.join(', ')} className="block max-w-40 truncate 2xl:max-w-56">
                    {row.properties.join(', ') || '—'}
                </span>
            ),
        },
        { id: 'howPaid', header: header.howPaid, cell: (row) => <span className="whitespace-nowrap">{howPaid(row)}</span> },
        { id: 'monthlyRent', header: header.monthlyRent, align: 'end', cell: (row) => <Amount value={row.monthlyRent} /> },
        hasSeveralMonths && { id: 'months', header: header.months, align: 'end', cell: (row) => <span className="tabular-nums">{formatNumber(row.monthCount)}</span> },
        { id: 'amount', header: header.amount, align: 'end', cell: (row) => <Amount value={row.amount} className="font-semibold" /> },
    ].filter(Boolean);

    // Each kind of tenant has a column of its own when there are two.
    const kinds = totals.kinds.length > 1 ? totals.kinds.map((row) => row.kind) : [];
    const monthColumns = [
        { id: 'month', header: t('reports.common.columns.month'), cell: (row) => <span className="font-medium whitespace-nowrap">{formatMonth(row.month)}</span> },
        ...kinds.map((kind) => ({ id: kind, header: t(`reports.rent.kinds.${kind}`), align: 'end', cell: (row) => <Amount value={row[kind]} /> })),
        { id: 'amount', header: total, align: 'end', cell: (row) => <Amount value={row.amount} className="font-semibold" /> },
    ];

    const downloadColumns = [
        { header: header.party, width: flow === 'in' ? 20 : 28, value: (row) => row.party },
        flow === 'in' && { header: header.kind, width: 11, value: (row) => t(`reports.rent.kinds.${row.kind}`) },
        { header: header.agreement, width: 12, value: (row) => row.agreement },
        { header: header.property, width: flow === 'in' ? 18 : 21, value: (row) => row.properties.join(', ') },
        { header: header.howPaid, width: 12, value: howPaid },
        { header: header.monthlyRent, width: 10, type: 'amount', value: (row) => row.monthlyRent },
        { header: header.months, width: 6, value: (row) => row.monthCount },
        { header: header.amount, width: 11, type: 'amount', value: (row) => row.amount },
    ].filter(Boolean);

    return (
        <ReportLayout
            title={title}
            description={description}
            icon={CalendarRangeIcon}
            company={company}
            prepared={prepared}
            period={period}
            actions={
                <DownloadMenu
                    routeName={ROUTES[flow]}
                    name={`${flow === 'in' ? 'standard-rent' : 'standard-landlord-rent'}-${period.from}_${period.to}`}
                    title={title}
                    company={company}
                    covers={full(period)}
                    preparedLine={preparedLine}
                    notes={[applied, amountsIn]}
                    figures={[
                        { label: totalLabel, value: formatCurrency(totals.amount, company.currency) },
                        ...kinds.map((kind, index) => ({ label: t(`reports.rent.kinds.${kind}`), value: formatCurrency(totals.kinds[index].amount, company.currency) })),
                    ]}
                    columns={downloadColumns}
                    total={totals.amount}
                    rowCount={agreements.total}
                    limit={downloadLimit}
                    sheets={[
                        {
                            name: t('reports.rent.standard.months'),
                            title: t('reports.rent.standard.months'),
                            columns: monthColumns.map((column, index) => ({ header: column.header, type: index === 0 ? 'text' : 'amount' })),
                            rows: months.map((row) => [formatMonth(row.month), ...kinds.map((kind) => row[kind]), row.amount]),
                            totals: [total, ...(kinds.length > 0 ? totals.kinds.map((row) => row.amount) : []), totals.amount],
                        },
                    ]}
                />
            }
            toolbar={<RentFilters list={list} flow={flow} period={period} properties={properties} periodProps={PERIODS} />}
        >
            <p className="hidden text-sm print:block">{applied}</p>

            <div aria-busy={list.isLoading} className={cn('flex flex-col gap-6 transition-opacity lg:gap-8', list.isLoading && 'opacity-60')}>
                <RentTotals totals={totals} label={totalLabel} currency={company.currency} count={count} />

                <ReportSection title={t(`reports.rent.standard.${flow}.list`)} description={`${full(period)}. ${amountsIn}`} flush={totals.count > 0}>
                    {totals.count > 0 ? (
                        <>
                            <DataTable
                                columns={columns}
                                rows={agreements.data}
                                rowKey="key"
                                footer={<TotalsRow columns={columns} values={{ party: total, agreement: count(totals.count), amount: amount(totals.amount) }} />}
                            />
                            <div className="px-4 pt-4 sm:px-5 lg:px-6 print:[&_button]:hidden">
                                <ListPagination
                                    paginator={agreements}
                                    perPage={list.query.perPage}
                                    options={PAGE_SIZES}
                                    onPageChange={(page) => list.visit({}, page)}
                                    onPerPageChange={(perPage) => list.visit({ perPage })}
                                />
                            </div>
                        </>
                    ) : (
                        <ReportEmpty>{t(`reports.rent.standard.${flow}.empty`)}</ReportEmpty>
                    )}
                </ReportSection>

                {hasSeveralMonths && totals.count > 0 && (
                    <ReportSection title={t('reports.rent.standard.months')} description={amountsIn} flush>
                        <DataTable
                            columns={monthColumns}
                            rows={months}
                            rowKey="month"
                            footer={
                                <TotalsRow
                                    columns={monthColumns}
                                    values={{ month: total, ...Object.fromEntries(totals.kinds.map((row) => [row.kind, amount(row.amount)])), amount: amount(totals.amount) }}
                                />
                            }
                        />
                    </ReportSection>
                )}
            </div>
        </ReportLayout>
    );
}
