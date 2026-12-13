import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { ArrowDownLeftIcon, ArrowUpRightIcon, HandCoinsIcon, SigmaIcon } from 'lucide-react';
import { useId } from 'react';
import { InfoTip } from './PaymentSection';

// The sheet's two columns: what each line is, and its amount. No lines between
// them; every other row is faintly shaded, as in the payments tables.
const ROW = 'grid grid-cols-[minmax(0,1fr)_11rem]';
const LABEL_CELL = 'flex min-w-0 items-center px-4 py-2';
const AMOUNT_CELL = 'flex items-center justify-end px-4 py-2 tabular-nums';

/**
 * The small icon by each statement's name, in the colour of its side.
 */
const STATEMENT_TONES = {
    emerald: 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-500/15 dark:bg-emerald-400/10 dark:text-emerald-300',
    brand: 'bg-blue-50 text-brand-blue ring-1 ring-brand-blue/15 dark:bg-brand-cyan/10 dark:text-brand-cyan',
    gold: 'bg-amber-50 text-amber-600 ring-1 ring-amber-500/20 dark:bg-amber-400/10 dark:text-amber-300',
};

/**
 * One statement of the summary as a small sheet: a header row, a row per
 * line (its explanation on hover) and the total underneath, kept level
 * with the other statements' totals. On a `signed` statement each line
 * shows whether it adds or takes away.
 */
function Statement({ tone, icon: Icon, title, lines, total, signed = false, currency }) {
    const { t, formatMoney } = useTranslation();
    const sign = (amount) => (!signed || amount === 0 ? '' : amount > 0 ? '+' : '−');

    return (
        <div className="flex flex-col">
            <div className={cn(ROW, 'bg-[color-mix(in_oklab,var(--foreground)_3.5%,var(--card))]')}>
                <h3 className={cn(LABEL_CELL, 'h-10 gap-2 py-0 text-[0.8125rem] font-semibold text-heading')}>
                    <span aria-hidden="true" className={cn('flex size-5.5 shrink-0 items-center justify-center rounded-full', STATEMENT_TONES[tone])}>
                        <Icon className="size-3.5" />
                    </span>
                    {title}
                </h3>
                <span className={cn(AMOUNT_CELL, 'h-10 py-0 text-xs font-semibold tracking-[0.04em] text-muted-foreground uppercase')}>{t('propertyPayments.sheet.amount')}</span>
            </div>
            <dl className="flex flex-col">
                {lines.map((line) => (
                    <div key={line.key} className={cn(ROW, 'even:bg-[color-mix(in_oklab,var(--foreground)_2.2%,var(--card))]')}>
                        <dt className={cn(LABEL_CELL, 'text-[0.875rem] text-foreground/85')} title={line.detail ?? undefined}>
                            <span className="truncate">{line.label}</span>
                            {line.note && <span className="ms-2 shrink-0 text-xs font-medium text-gold-ink">{line.note}</span>}
                        </dt>
                        <dd className={cn(AMOUNT_CELL, 'text-[0.875rem] font-medium', line.amount === 0 && 'text-muted-foreground')}>
                            {sign(line.amount)}
                            {formatMoney(Math.abs(line.amount), currency)}
                        </dd>
                    </div>
                ))}
            </dl>
            <div aria-hidden="true" className="flex-1" />
            <dl>
                <div className={cn(ROW, 'bg-[color-mix(in_oklab,var(--color-brand-blue)_7%,var(--card))] text-heading')}>
                    <dt className={cn(LABEL_CELL, 'flex-col items-start justify-center py-2.5 text-[0.875rem] font-semibold')}>
                        {total.label}
                        {total.detail && <span className="text-xs font-normal text-muted-foreground">{total.detail}</span>}
                    </dt>
                    <dd className={cn(AMOUNT_CELL, 'py-2.5 font-display text-base font-extrabold tracking-[-0.01em]', total.className)}>{formatMoney(Math.abs(total.amount), currency)}</dd>
                </div>
            </dl>
        </div>
    );
}

/**
 * Under both sides, the period in short, laid out like a spreadsheet. The
 * camp boss's cash: what was collected, less the bills paid out of it,
 * less what was already handed over, with anything from before brought
 * forward, leaves what is to hand over (or, below nothing, what the
 * company owes back). Then the income by cheque, transfer and cash, and
 * the property's own income, the expenses to the landlord, the contractors
 * and on bills, and, as the last row, the profit or loss they leave.
 * `handover` is the admin's button to confirm the cash, by the title.
 */
export default function PeriodSummary({ summary, periodLabel, currency, handover }) {
    const { t, formatMoney } = useTranslation();
    const id = useId();
    const { campBoss, income, expenses, profit } = summary;
    const words = (key, values) => t(`propertyPayments.summary.${key}`, values);
    const isOwed = campBoss.toHandOver < 0;

    return (
        <section aria-labelledby={`${id}-title`} className="overflow-hidden rounded-2xl bg-card shadow-(--card-shadow) ring-1 ring-foreground/[0.08]">
            <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-5">
                <div className="flex min-w-0 items-center gap-3.5">
                    <span
                        aria-hidden="true"
                        className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-brand-blue ring-1 ring-brand-blue/10 dark:bg-brand-cyan/10 dark:text-brand-cyan"
                    >
                        <SigmaIcon className="size-5" />
                    </span>
                    <h2 id={`${id}-title`} className="flex flex-wrap items-center gap-2 font-display text-lg font-bold tracking-[-0.02em] text-heading sm:text-[1.1875rem]">
                        {words('title', { period: periodLabel })}
                        <InfoTip text={words('description', { period: periodLabel })} />
                    </h2>
                </div>
                {handover && <div className="flex shrink-0 items-center gap-2">{handover}</div>}
            </div>

            <div className="grid gap-6 px-4 pb-5 sm:px-6 lg:grid-cols-3 [&>*]:overflow-hidden [&>*]:rounded-xl">
                <Statement
                    tone="emerald"
                    icon={HandCoinsIcon}
                    title={words('campBoss.title')}
                    currency={currency}
                    signed
                    lines={[
                        { key: 'collected', label: words('campBoss.collected'), detail: words('campBoss.collectedDetail'), amount: campBoss.received },
                        { key: 'spent', label: words('campBoss.spent'), detail: words('campBoss.spentDetail'), amount: -campBoss.spent },
                        campBoss.broughtForward !== 0 && {
                            key: 'broughtForward',
                            label: words('campBoss.broughtForward'),
                            detail: words('campBoss.broughtForwardDetail', { period: periodLabel }),
                            amount: campBoss.broughtForward,
                        },
                        campBoss.settled !== 0 && { key: 'settled', label: words('campBoss.settled'), amount: -campBoss.settled },
                    ].filter(Boolean)}
                    total={{
                        label: words(`campBoss.${isOwed ? 'owed' : 'toHandOver'}`),
                        detail: campBoss.toHandOver === 0 && campBoss.received + campBoss.broughtForward > 0 ? words('campBoss.allHandedOver') : null,
                        amount: campBoss.toHandOver,
                        className: isOwed ? 'text-destructive' : campBoss.toHandOver > 0 ? 'text-gold-ink' : 'text-success',
                    }}
                />
                <Statement
                    tone="brand"
                    icon={ArrowDownLeftIcon}
                    title={words('income.title')}
                    currency={currency}
                    lines={[
                        {
                            key: 'contractCheques',
                            label: words('income.contractCheques'),
                            detail: words('income.contractChequesDetail'),
                            amount: income.contractCheques,
                        },
                        ...(income.chequesSettled > 0
                            ? [{ key: 'chequesSettled', label: words('income.chequesSettled'), detail: words('income.chequesSettledDetail'), amount: income.chequesSettled }]
                            : []),
                        {
                            key: 'rentalCheques',
                            label: words('income.rentalCheques'),
                            detail: words('income.rentalChequesDetail'),
                            amount: income.rentalCheques,
                        },
                        {
                            key: 'transfers',
                            label: words('income.transfers'),
                            note: income.notVerified > 0 ? words('income.notVerified', { amount: formatMoney(income.notVerified, currency) }) : null,
                            detail: income.notVerified > 0 ? words('income.notVerifiedDetail') : null,
                            amount: income.transfers,
                        },
                        { key: 'cash', label: words('income.cash'), amount: income.cash },
                        { key: 'propertyIncome', label: words('income.propertyIncome'), detail: words('income.propertyIncomeDetail'), amount: income.propertyIncome },
                    ]}
                    total={{ label: words('income.total'), amount: income.total, className: 'text-success' }}
                />
                <Statement
                    tone="gold"
                    icon={ArrowUpRightIcon}
                    title={words('expenses.title')}
                    currency={currency}
                    lines={[
                        { key: 'landlord', label: words('expenses.landlord'), amount: expenses.landlord },
                        { key: 'contracts', label: words('expenses.contracts'), detail: words('expenses.contractsDetail'), amount: expenses.contracts },
                        { key: 'utilities', label: words('expenses.utilities'), amount: expenses.utilities },
                        { key: 'bills', label: words('expenses.bills'), amount: expenses.bills },
                        { key: 'others', label: words('expenses.others'), amount: expenses.others },
                    ]}
                    total={{ label: words('expenses.total'), amount: expenses.total, className: 'text-gold-ink' }}
                />
            </div>

            <div className="flex flex-col gap-1 border-t-2 border-foreground/10 bg-muted/60 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="flex flex-col">
                    <span className="text-[0.9375rem] font-semibold">{words(profit < 0 ? 'loss' : 'profit', { period: periodLabel })}</span>
                    <span className="text-[0.8125rem] text-muted-foreground tabular-nums">
                        {words('formula', { income: formatMoney(income.total, currency), expenses: formatMoney(expenses.total, currency) })}
                    </span>
                </div>
                <span className={cn('font-heading text-2xl font-bold tracking-tight tabular-nums', profit < 0 ? 'text-destructive' : 'text-success')}>
                    {profit < 0 ? '−' : ''}
                    {formatMoney(Math.abs(profit), currency)}
                </span>
            </div>
        </section>
    );
}
