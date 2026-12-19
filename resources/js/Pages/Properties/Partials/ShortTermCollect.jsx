import DataTable from '@/Components/DataTable';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { CircleCheckIcon, KeyRoundIcon } from 'lucide-react';
import { CollectForm, useUnitsSummary } from './BillingPanel';

/**
 * Each month by where it stands: paid in green, covered by credit in sky
 * blue (both ticked), still to pay in amber, the next one dashed.
 */
const MONTH_TONES = {
    paid: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-400/10 dark:text-emerald-300',
    credit: 'bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-400/10 dark:text-sky-300',
    partial: 'bg-amber-50 text-amber-800 ring-amber-600/25 dark:bg-amber-400/10 dark:text-amber-200',
    unpaid: 'bg-amber-50 text-amber-800 ring-amber-600/25 dark:bg-amber-400/10 dark:text-amber-200',
    upcoming: 'bg-card text-slate-600 ring-slate-300 ring-dashed dark:text-muted-foreground dark:ring-white/20',
};

/**
 * A rental's months, each as a small chip with its date and where it
 * stands: paid, from credit with nothing charged, what is still to pay,
 * or the next payment and its amount.
 */
function MonthStrip({ months, currency }) {
    const { t, formatCurrency, formatDate } = useTranslation();

    return (
        <ol aria-label={t('propertyAllocation.billing.months.label')} className="flex flex-wrap items-center gap-1.5">
            {months.map((month) => {
                const isSettled = month.status === 'paid' || month.status === 'credit';

                return (
                    <li
                        key={month.start}
                        className={cn(
                            'inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[0.8125rem] font-medium whitespace-nowrap ring-1 ring-inset',
                            month.status === 'upcoming' && 'border border-dashed border-slate-300 ring-0 dark:border-white/20',
                            MONTH_TONES[month.status],
                        )}
                    >
                        {isSettled ? (
                            <CircleCheckIcon aria-hidden="true" className="size-3.5 shrink-0" />
                        ) : (
                            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
                        )}
                        <span className="font-semibold tabular-nums">{formatDate(month.start)}</span>
                        <span aria-hidden="true" className="opacity-50">
                            ·
                        </span>
                        <span className="tabular-nums">{t(`propertyAllocation.billing.months.${month.status}`, { amount: formatCurrency(month.left, currency) })}</span>
                    </li>
                );
            })}
        </ol>
    );
}

/**
 * Each short-term rental here that still owes, laid out like a
 * spreadsheet with every detail in sight: the renter with its rental
 * number, what it holds here, since when and its monthly rent; its months
 * one by one with what each still owes and the next payment; what fell
 * due in the period and what is left to pay; and, in the last column, a
 * slim form to record what it paid today and how. Cash stays with the camp boss, while a bank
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
            className: 'min-w-[19rem] whitespace-normal',
            cell: (rental) => (
                <div className="flex min-w-0 flex-col gap-0.5">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span dir="auto" className="truncate font-display text-base font-bold text-heading">
                            {rental.client.name}
                        </span>
                        <Link
                            href={route('rentals.show', rental.id)}
                            className="rounded-md bg-blue-50 px-1.5 font-mono text-xs leading-5 font-semibold text-brand-royal ring-1 ring-brand-blue/15 ring-inset hover:bg-blue-100 dark:bg-brand-cyan/10 dark:text-brand-cyan"
                        >
                            {rental.number}
                        </Link>
                    </div>
                    <span className="text-[0.8125rem] text-slate-500 tabular-nums dark:text-muted-foreground">
                        {[
                            unitsSummary(rental.units) || t('propertyAllocation.billing.nothingHere'),
                            `${formatDate(rental.startsOn)} – ${rental.endsOn ? formatDate(rental.endsOn) : t('propertyPayments.collect.untilEnded')}`,
                            t('propertyPayments.collect.monthly', { amount: formatCurrency(rental.monthly, currency) }),
                        ].join(' · ')}
                    </span>
                </div>
            ),
        },
        {
            id: 'months',
            header: t('propertyPayments.sheet.months'),
            className: 'min-w-[20rem] whitespace-normal',
            cell: (rental) => (rental.months.length > 0 ? <MonthStrip months={rental.months} currency={currency} /> : <span className="text-muted-foreground">—</span>),
        },
        {
            id: 'leftToPay',
            header: t('propertyPayments.sheet.leftToPay'),
            align: 'end',
            cell: (rental) => {
                const { toPay, charged, broughtForward } = rental.statement;
                const creditUsed = Math.min(Math.max(-broughtForward, 0), charged);

                return (
                    <div className="flex flex-col items-end gap-0.5">
                        <span className="text-[0.8125rem] text-slate-500 tabular-nums dark:text-muted-foreground">
                            {t('propertyPayments.collect.dueInPeriod', { amount: formatCurrency(charged, currency) })}
                        </span>
                        {creditUsed > 0 && (
                            <span className="text-[0.8125rem] text-sky-700 tabular-nums dark:text-sky-300">
                                {t('propertyPayments.collect.fromCredit', { amount: formatCurrency(creditUsed, currency) })}
                            </span>
                        )}
                        <span className="font-display text-base font-extrabold text-amber-700 tabular-nums dark:text-amber-300">
                            {t('propertyPayments.collect.leftToPay', { amount: formatCurrency(toPay, currency) })}
                        </span>
                    </div>
                );
            },
        },
        {
            id: 'record',
            header: t('propertyPayments.sheet.record'),
            className: 'py-2',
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
        // A faint line under each rental keeps one company's row apart from the next; the totals row closes the list without one.
        <div className="flex flex-col border-t [&_tbody_tr]:border-b [&_tbody_tr]:border-slate-200 [&_tbody_tr:last-child]:border-b-0 [&_tbody_td]:py-3.5 dark:[&_tbody_tr]:border-white/[0.08]">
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
                    leftToPay: <span className={cn('font-display font-extrabold tabular-nums', leftToPay > 0 && 'text-amber-700 dark:text-amber-300')}>{formatMoney(leftToPay, currency)}</span>,
                }}
            />
        </div>
    );
}
