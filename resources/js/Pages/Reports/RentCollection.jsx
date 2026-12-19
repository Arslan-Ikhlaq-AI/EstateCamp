import DataTable, { TotalsRow } from '@/Components/DataTable';
import { transactionHref } from '@/Components/FinanceBadges';
import ListPagination from '@/Components/ListPagination';
import { usePeriodLabel } from '@/Components/PeriodFilter';
import ReportLayout, { Amount, ReportEmpty, ReportSection, useAmountFormat } from '@/Components/ReportLayout';
import { useListQuery } from '@/hooks/use-list-query';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { HandCoinsIcon, KeyRoundIcon } from 'lucide-react';
import { DEFAULTS, DownloadMenu, KindBadge, NO_FILTERS, PAGE_SIZES, RentFilters, RentTotals, useAppliedFilters } from './Partials/RentReport';

const ROUTES = { in: 'reports.rent_collection', out: 'reports.landlord_rent_paid' };
const ICONS = { in: HandCoinsIcon, out: KeyRoundIcon };
const RELOADED = ['prepared', 'period', 'totals', 'payments'];

/**
 * Rent on the day it was paid, for its whole amount: what tenants paid
 * (`flow` in) or what landlords were paid (out). A month nobody paid in
 * shows nothing, however many months an earlier payment was for.
 */
export default function RentCollection({ company, flow, ...props }) {
    const { t } = useTranslation();

    if (company === null) {
        return <ReportLayout title={t(`reports.rent.collection.${flow}.title`)} description={t(`reports.rent.collection.${flow}.description`)} icon={ICONS[flow]} company={null} />;
    }

    // Both directions are this one page, so moving between them starts afresh.
    return <Report key={flow} company={company} flow={flow} {...props} />;
}

function Report({ flow, company, prepared, period, filters, properties, totals, payments, downloadLimit }) {
    const { t, formatCurrency, formatDate } = useTranslation();
    const { full } = usePeriodLabel();
    const amount = useAmountFormat();
    const list = useListQuery({ routeName: ROUTES[flow], filters, defaults: DEFAULTS, facetKeys: [], only: RELOADED, resetTo: NO_FILTERS });
    const applied = useAppliedFilters({ filters, properties });

    const title = t(`reports.rent.collection.${flow}.title`);
    const description = t(`reports.rent.collection.${flow}.description`);
    const totalLabel = t(`reports.rent.collection.${flow}.total`);
    const amountsIn = t('reports.common.amountsIn', { currency: company.currency });
    const preparedLine = t('reports.common.prepared', { date: formatDate(prepared.date), time: prepared.time, name: prepared.by });
    const count = (number) => t('reports.common.payments', { count: number });
    const methodName = (method) => (method ? t(`leasing.methods.${method}`) : t('reports.payments.noMethod'));
    const paidFor = (row) => {
        if (!row.from) {
            return row.paidAhead ? t('reports.rent.paidAhead') : '—';
        }

        const days = `${formatDate(row.from)} – ${formatDate(row.to)}`;

        return row.paidAhead ? `${days} ${t('reports.rent.andLater')}` : days;
    };

    const header = {
        date: t('reports.rent.columns.paidOn'),
        party: t(`reports.rent.columns.party.${flow}`),
        kind: t('reports.rent.columns.kind'),
        agreement: t(`reports.rent.columns.agreement.${flow}`),
        number: t(`reports.rent.columns.number.${flow}`),
        property: t('reports.common.columns.property'),
        paidFor: t('reports.rent.columns.paidFor'),
        method: t('reports.payments.columns.method'),
        amount: t('reports.payments.columns.amount'),
    };

    const columns = [
        { id: 'date', header: header.date, cell: (row) => <span className="whitespace-nowrap tabular-nums">{formatDate(row.date)}</span> },
        {
            id: 'party',
            header: header.party,
            cell: (row) => (
                <div className="flex min-w-0 flex-col">
                    <span dir="auto" className="max-w-44 truncate font-medium 2xl:max-w-64">
                        {row.party ?? '—'}
                    </span>
                    <Link href={transactionHref(row)} className="w-fit text-xs text-muted-foreground underline-offset-4 hover:text-brand-ink hover:underline">
                        {row.number}
                    </Link>
                </div>
            ),
        },
        flow === 'in' && { id: 'kind', header: header.kind, cell: (row) => <KindBadge kind={row.kind} /> },
        { id: 'agreement', header: header.agreement, cell: (row) => <span className="whitespace-nowrap">{row.agreement ?? '—'}</span> },
        {
            id: 'property',
            header: header.property,
            cell: (row) => (
                <span dir="auto" title={row.properties.join(', ')} className="block max-w-32 truncate 2xl:max-w-48">
                    {row.properties.join(', ') || '—'}
                </span>
            ),
        },
        { id: 'paidFor', header: header.paidFor, cell: (row) => <span className="whitespace-nowrap tabular-nums">{paidFor(row)}</span> },
        { id: 'method', header: header.method, cell: (row) => <span className="whitespace-nowrap">{methodName(row.method)}</span> },
        { id: 'amount', header: header.amount, align: 'end', cell: (row) => <Amount value={row.amount} className="font-semibold" /> },
    ].filter(Boolean);

    const downloadColumns = [
        { header: header.date, width: flow === 'in' ? 8.5 : 9, type: 'date', value: (row) => row.date },
        { header: header.party, width: flow === 'in' ? 14 : 19, value: (row) => row.party },
        flow === 'in' && { header: header.kind, width: 8, value: (row) => t(`reports.rent.kinds.${row.kind}`) },
        { header: header.agreement, width: flow === 'in' ? 10 : 11, value: (row) => row.agreement },
        { header: header.number, width: flow === 'in' ? 12 : 9, value: (row) => row.number },
        { header: header.property, width: flow === 'in' ? 13 : 16, value: (row) => row.properties.join(', ') },
        { header: header.paidFor, width: flow === 'in' ? 17 : 18, value: paidFor },
        { header: header.method, width: flow === 'in' ? 9 : 8, value: (row) => methodName(row.method) },
        { header: header.amount, width: flow === 'in' ? 8.5 : 10, type: 'amount', value: (row) => row.amount },
    ].filter(Boolean);

    return (
        <ReportLayout
            title={title}
            description={description}
            icon={ICONS[flow]}
            company={company}
            prepared={prepared}
            period={period}
            actions={
                <DownloadMenu
                    routeName={ROUTES[flow]}
                    name={`${flow === 'in' ? 'rent-collection' : 'landlord-rent-paid'}-${period.from ? `${period.from}_${period.to}` : 'all-time'}`}
                    title={title}
                    company={company}
                    covers={full(period)}
                    preparedLine={preparedLine}
                    notes={[applied, amountsIn]}
                    figures={[
                        { label: totalLabel, value: formatCurrency(totals.amount, company.currency) },
                        ...(totals.kinds.length > 1 ? totals.kinds.map((row) => ({ label: t(`reports.rent.kinds.${row.kind}`), value: formatCurrency(row.amount, company.currency) })) : []),
                    ]}
                    columns={downloadColumns}
                    total={totals.amount}
                    rowCount={payments.total}
                    limit={downloadLimit}
                />
            }
            toolbar={<RentFilters list={list} flow={flow} period={period} properties={properties} />}
        >
            <p className="hidden text-sm print:block">{applied}</p>

            <div aria-busy={list.isLoading} className={cn('flex flex-col gap-6 transition-opacity lg:gap-8', list.isLoading && 'opacity-60')}>
                <RentTotals totals={totals} label={totalLabel} currency={company.currency} count={count} />

                <ReportSection title={t(`reports.rent.collection.${flow}.list`)} description={`${full(period)}. ${amountsIn}`} flush={totals.count > 0}>
                    {totals.count > 0 ? (
                        <>
                            <DataTable
                                columns={columns}
                                rows={payments.data}
                                rowKey="key"
                                footer={<TotalsRow columns={columns} values={{ date: t('reports.common.total'), party: count(totals.count), amount: amount(totals.amount) }} />}
                            />
                            <div className="px-4 pt-4 sm:px-5 lg:px-6 print:[&_button]:hidden">
                                <ListPagination
                                    paginator={payments}
                                    perPage={list.query.perPage}
                                    options={PAGE_SIZES}
                                    onPageChange={(page) => list.visit({}, page)}
                                    onPerPageChange={(perPage) => list.visit({ perPage })}
                                />
                            </div>
                        </>
                    ) : (
                        <ReportEmpty>{t(`reports.rent.collection.${flow}.empty`)}</ReportEmpty>
                    )}
                </ReportSection>
            </div>
        </ReportLayout>
    );
}
