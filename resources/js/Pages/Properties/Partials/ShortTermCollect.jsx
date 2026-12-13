import DataTable from '@/Components/DataTable';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { CircleCheckIcon, KeyRoundIcon } from 'lucide-react';
import { CollectForm, useUnitsSummary } from './BillingPanel';

/**
 * Each month's little cell by where it stands: paid in green, covered by
 * credit on the brand cyan, still to pay in amber, the next one dashed.
 */
const MONTH_TONES = {
    paid: 'bg-success/12 text-success',
    credit: 'bg-brand-cyan/12 text-brand-ink',
    partial: 'bg-warning/15 text-warning',
    unpaid: 'bg-warning/15 text-warning',
    upcoming: 'border border-dashed border-foreground/20 text-muted-foreground',
};

/**
 * A rental's months as a strip of small coloured cells, each named by its
 * month, with the full wording (date and what is left) on hover and for
 * screen readers.
 */
function MonthStrip({ months, currency }) {
    const { t, locale, formatCurrency, formatDate } = useTranslation();
    const monthName = new Intl.DateTimeFormat(LOCALES[locale].intl, { month: 'short' });

    return (
        <ol aria-label={t('propertyAllocation.billing.months.label')} className="flex flex-wrap items-center gap-1">
            {months.map((month) => {
                const wording = `${formatDate(month.start)} · ${t(`propertyAllocation.billing.months.${month.status}`, { amount: formatCurrency(month.left, currency) })}`;

                return (
                    <li key={month.start} title={wording}>
                        <span className={cn('inline-flex h-5 min-w-8 items-center justify-center rounded px-1 text-[0.6875rem] font-semibold', MONTH_TONES[month.status])}>
                            <span aria-hidden="true">{monthName.format(new Date(`${month.start}T00:00:00`))}</span>
                            <span className="sr-only">{wording}</span>
                        </span>
                    </li>
                );
            })}
        </ol>
    );
}

/**
 * Each short-term rental here that still owes, laid out like a
 * spreadsheet: the renter, the rental, its monthly rent, its months, what
 * is left to pay and, in the last column, a slim form to record what it
 * paid today and how. Cash stays with the camp boss, while a bank
 * transfer or a cheque goes to the bank. Whatever is paid comes off its
 * bill, and more than it owes is credit that comes off the next months,
 * and a submitted cheque or transfer counts as paid. A rental paid up,
 * by any of them, leaves the list.
 */
export default function ShortTermCollect({ rentals, currency, propertyId, period, periodLabel, methods, banks }) {
    const { t, formatCurrency, formatDate, formatMoney } = useTranslation();
    const unitsSummary = useUnitsSummary();
    const owing = rentals.filter((rental) => rental.statement.toPay > 0);
    const listed = owing;
    const leftToPay = Math.round(owing.reduce((sum, rental) => sum + rental.statement.toPay, 0) * 100) / 100;

    if (rentals.length === 0) {
        return (
            <Empty className="border-t py-8 md:py-10">
                <EmptyHeader>
                    <EmptyMedia variant="icon">
                        <KeyRoundIcon />
                    </EmptyMedia>
                    <EmptyTitle>{t('propertyPayments.collect.empty.title', { period: periodLabel })}</EmptyTitle>
                    <EmptyDescription>{t('propertyPayments.collect.empty.description')}</EmptyDescription>
                </EmptyHeader>
            </Empty>
        );
    }

    const columns = [
        {
            id: 'renter',
            header: t('propertyPayments.sheet.renter'),
            cell: (rental) => (
                <span
                    dir="auto"
                    title={[
                        rental.client.name,
                        unitsSummary(rental.units) || t('propertyAllocation.billing.nothingHere'),
                        `${formatDate(rental.startsOn)} – ${rental.endsOn ? formatDate(rental.endsOn) : t('propertyAllocation.openEnded')}`,
                    ].join(' · ')}
                    className="block max-w-56 truncate"
                >
                    {rental.client.name}
                </span>
            ),
        },
        {
            id: 'rental',
            header: t('propertyPayments.sheet.rental'),
            cell: (rental) => (
                <Link href={route('rentals.show', rental.id)} className="font-medium underline-offset-4 hover:text-brand-ink hover:underline">
                    {rental.number}
                </Link>
            ),
        },
        {
            id: 'monthly',
            header: t('propertyPayments.sheet.monthly'),
            align: 'end',
            cell: (rental) => <span className="tabular-nums">{formatMoney(rental.monthly, currency)}</span>,
        },
        {
            id: 'months',
            header: t('propertyPayments.sheet.months'),
            cell: (rental) => (rental.months.length > 0 ? <MonthStrip months={rental.months} currency={currency} /> : <span className="text-muted-foreground">—</span>),
        },
        {
            id: 'leftToPay',
            header: t('propertyPayments.sheet.leftToPay'),
            align: 'end',
            cell: (rental) => {
                const { toPay, charged, broughtForward } = rental.statement;
                const creditUsed = Math.min(Math.max(-broughtForward, 0), charged);
                const detail = [
                    t('propertyPayments.collect.dueInPeriod', { amount: formatCurrency(charged, currency) }),
                    creditUsed > 0 && t('propertyPayments.collect.fromCredit', { amount: formatCurrency(creditUsed, currency) }),
                ]
                    .filter(Boolean)
                    .join(' · ');

                return (
                    <span title={detail} className="font-semibold text-gold-ink tabular-nums">
                        {formatMoney(toPay, currency)}
                    </span>
                );
            },
        },
        {
            id: 'record',
            header: t('propertyPayments.sheet.record'),
            className: 'py-1.5',
            cell: (rental) => (
                <CollectForm
                    account={rental}
                    currency={currency}
                    propertyId={propertyId}
                    through={period.to}
                    methods={methods}
                    banks={banks}
                    showsStanding={false}
                    compact
                />
            ),
        },
    ];

    if (owing.length === 0) {
        return (
            <p className="flex items-center justify-center gap-1.5 border-t px-4 py-3 text-[0.8125rem] font-medium text-success">
                <CircleCheckIcon aria-hidden="true" className="size-4" />
                {t('propertyPayments.collect.allPaid', { period: periodLabel })}
            </p>
        );
    }

    return (
        <div className="flex flex-col border-t">
            <DataTable
                columns={columns}
                rows={listed}
                rowKey="key"
                variant="sheet"
                totals={{
                    renter: (
                        <span className="flex items-baseline gap-1.5">
                            {t('propertyPayments.sheet.total')}
                            <span className="text-xs font-normal text-muted-foreground">{t('propertyPayments.sheet.rentals', { count: listed.length })}</span>
                        </span>
                    ),
                    leftToPay: <span className={cn('tabular-nums', leftToPay > 0 && 'text-gold-ink')}>{formatMoney(leftToPay, currency)}</span>,
                }}
            />
        </div>
    );
}
