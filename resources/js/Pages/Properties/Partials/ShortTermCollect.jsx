import DataTable from '@/Components/DataTable';
import Money, { MoneyText } from '@/Components/Money';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { CircleCheckIcon, KeyRoundIcon } from 'lucide-react';
import { CollectForm, useUnitsSummary } from './BillingPanel';

/**
 * Each month by where it stands: paid in green, covered by credit in sky
 * blue (both ticked), still to pay in amber.
 */
const MONTH_TONES = {
    paid: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-400/10 dark:text-emerald-300',
    credit: 'bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-400/10 dark:text-sky-300',
    partial: 'bg-amber-50 text-amber-800 ring-amber-600/25 dark:bg-amber-400/10 dark:text-amber-200',
    unpaid: 'bg-amber-50 text-amber-800 ring-amber-600/25 dark:bg-amber-400/10 dark:text-amber-200',
};

/**
 * A rental's months, each as a small chip with its date and where it
 * stands: paid, from credit with nothing charged, or what is still to pay.
 */
function MonthStrip({ months, currency }) {
    const { t, formatDate } = useTranslation();

    return (
        <ol aria-label={t('propertyAllocation.billing.months.label')} className="flex flex-wrap items-center gap-1.5">
            {months.map((month) => {
                const isSettled = month.status === 'paid' || month.status === 'credit';

                return (
                    <li
                        key={month.start}
                        className={cn(
                            'inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[0.8125rem] font-medium whitespace-nowrap ring-1 ring-inset',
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
                        <span className="tabular-nums">
                            <MoneyText whole currency={currency} text={(money) => t(`propertyAllocation.billing.months.${month.status}`, { amount: money(month.left) })} />
                        </span>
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
 * one by one with what each still owes, without the next one to come; what
 * fell due in the period and what is left to pay; and, in the last column, a
 * slim form to record what it paid today and how. Cash stays with the camp boss, while a bank
 * transfer or a cheque goes to the bank. Whatever is paid comes off its
 * bill, and more than it owes is credit that comes off the next months,
 * and a submitted cheque or transfer counts as paid. A rental paid up,
 * by any of them, leaves the list.
 */
export default function ShortTermCollect({ rentals, currency, propertyId, period, periodLabel, methods, banks }) {
    const { t, formatDate } = useTranslation();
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
                        ].join(' · ')}
                        {' · '}
                        <MoneyText whole currency={currency} text={(money) => t('propertyPayments.collect.monthly', { amount: money(rental.monthly) })} />
                    </span>
                </div>
            ),
        },
        {
            id: 'months',
            header: t('propertyPayments.sheet.months'),
            className: 'min-w-[20rem] whitespace-normal',
            cell: (rental) => {
                const months = rental.months.filter((month) => month.status !== 'upcoming');

                return months.length > 0 ? <MonthStrip months={months} currency={currency} /> : <span className="text-muted-foreground">—</span>;
            },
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
                            <MoneyText whole currency={currency} text={(money) => t('propertyPayments.collect.dueInPeriod', { amount: money(charged) })} />
                        </span>
                        {creditUsed > 0 && (
                            <span className="text-[0.8125rem] text-sky-700 tabular-nums dark:text-sky-300">
                                <MoneyText whole currency={currency} text={(money) => t('propertyPayments.collect.fromCredit', { amount: money(creditUsed) })} />
                            </span>
                        )}
                        <span className="font-display text-base font-extrabold text-amber-700 tabular-nums dark:text-amber-300">
                            <MoneyText whole currency={currency} text={(money) => t('propertyPayments.collect.leftToPay', { amount: money(toPay) })} />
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
                    leftToPay: <span className={cn('font-display font-extrabold tabular-nums', leftToPay > 0 && 'text-amber-700 dark:text-amber-300')}><Money value={leftToPay} currency={currency} /></span>,
                }}
            />
        </div>
    );
}
