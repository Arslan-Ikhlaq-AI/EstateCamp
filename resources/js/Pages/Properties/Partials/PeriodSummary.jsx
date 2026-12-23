import Money, { MoneyText } from '@/Components/Money';
import { Button } from '@/components/ui/button';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import {
    ArrowDownLeftIcon,
    ArrowUpRightIcon,
    CalendarClockIcon,
    ChevronUpIcon,
    HandCoinsIcon,
    ScaleIcon,
    SigmaIcon,
    TrendingDownIcon,
    TrendingUpIcon,
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { InfoTip } from './PaymentSection';

// The sheet's two columns: what each line is, and its amount. No lines between
// them; every other row is faintly shaded, as in the payments tables.
const ROW = 'grid grid-cols-[minmax(0,1fr)_11rem]';
const LABEL_CELL = 'flex min-w-0 items-center px-4 py-2';
const AMOUNT_CELL = 'flex items-center justify-end px-4 py-2 tabular-nums';

/**
 * Each statement in the colour of its side: a solid icon by its name, and
 * the hue (`tint`) that washes its header and total rows and edges it.
 */
const STATEMENT_TONES = {
    emerald: { icon: 'bg-emerald-600 text-white shadow-emerald-600/30', tint: '#059669' },
    brand: { icon: 'bg-brand-royal text-white shadow-brand-royal/30 dark:bg-brand-cyan dark:text-brand-navy', tint: '#2554c7' },
    gold: { icon: 'bg-amber-500 text-white shadow-amber-500/30', tint: '#d97706' },
};

/**
 * One statement of the summary as a small sheet: a header row, a row per
 * line (its explanation on hover) and the total underneath, kept level
 * with the other statements' totals. On a `signed` statement each line
 * shows whether it adds or takes away.
 */
function Statement({ tone, icon: Icon, title, lines, total, signed = false, currency }) {
    const { t } = useTranslation();
    const sign = (amount) => (!signed || amount === 0 ? '' : amount > 0 ? '+' : '−');

    return (
        <div
            style={{ '--statement-tint': STATEMENT_TONES[tone].tint }}
            className="flex flex-col ring-1 ring-[color-mix(in_oklab,var(--statement-tint)_22%,var(--card))] ring-inset"
        >
            <div className={cn(ROW, 'bg-[color-mix(in_oklab,var(--statement-tint)_9%,var(--card))]')}>
                <h3 className={cn(LABEL_CELL, 'h-12 gap-2.5 py-0 font-display text-base font-bold text-heading')}>
                    <span aria-hidden="true" className={cn('flex size-7 shrink-0 items-center justify-center rounded-lg shadow-md', STATEMENT_TONES[tone].icon)}>
                        <Icon className="size-4" strokeWidth={2.25} />
                    </span>
                    {title}
                </h3>
                <span
                    className={cn(
                        AMOUNT_CELL,
                        'h-12 py-0 text-xs font-bold tracking-[0.05em] text-[color-mix(in_oklab,var(--statement-tint)_70%,var(--foreground))] uppercase',
                    )}
                >
                    {t('propertyPayments.sheet.amount')}
                </span>
            </div>
            <dl className="flex flex-col">
                {lines.map((line) => (
                    <div key={line.key} className={cn(ROW, 'even:bg-[color-mix(in_oklab,var(--foreground)_2.2%,var(--card))]')}>
                        <dt className={cn(LABEL_CELL, 'text-sm text-foreground/85')} title={line.detail ?? undefined}>
                            <span className="truncate">{line.label}</span>
                            {line.note && <span className="ms-2 shrink-0 text-xs font-medium text-gold-ink">{line.note}</span>}
                        </dt>
                        <dd className={cn(AMOUNT_CELL, 'text-sm font-semibold', line.amount === 0 && 'text-muted-foreground')}>
                            {sign(line.amount)}
                            <Money value={Math.abs(line.amount)} currency={currency} />
                        </dd>
                    </div>
                ))}
            </dl>
            <div aria-hidden="true" className="flex-1" />
            <dl>
                <div
                    className={cn(
                        ROW,
                        'border-t border-[color-mix(in_oklab,var(--statement-tint)_20%,var(--card))] bg-[color-mix(in_oklab,var(--statement-tint)_10%,var(--card))] text-heading',
                    )}
                >
                    <dt className={cn(LABEL_CELL, 'flex-col items-start justify-center py-3 text-sm font-bold')}>
                        {total.label}
                        {total.detail && <span className="text-xs font-normal text-muted-foreground">{total.detail}</span>}
                    </dt>
                    <dd className={cn(AMOUNT_CELL, 'py-3 font-display text-[1.0625rem] font-extrabold tracking-[-0.01em]', total.className)}>
                        <Money value={Math.abs(total.amount)} currency={currency} />
                    </dd>
                </div>
            </dl>
        </div>
    );
}

// An estimate's four columns: the line, what is expected, how much of it is done, and what is left.
const ESTIMATE_ROW = 'grid min-w-[30rem] grid-cols-[minmax(0,1fr)_repeat(3,7.25rem)]';

/**
 * One side's estimate as a small sheet: for each line what the period is
 * expected to bring in (or take out), how much of it has been received (or
 * paid) and what is still to come, with the share done by the title.
 */
function EstimateSheet({ tone, icon: Icon, title, columns, estimate, lines, totalLabel, currency }) {
    const { t } = useTranslation();
    const doneShare = estimate.total > 0 ? Math.round((estimate.done / estimate.total) * 100) : null;
    const amountCell = (amount, className) => (
        <span className={cn(AMOUNT_CELL, 'px-3', amount === 0 && 'text-muted-foreground', className)}>
            <Money value={amount} currency={currency} />
        </span>
    );

    return (
        <div
            style={{ '--statement-tint': STATEMENT_TONES[tone].tint }}
            className="flex flex-col overflow-x-auto rounded-xl ring-1 ring-[color-mix(in_oklab,var(--statement-tint)_22%,var(--card))] ring-inset"
        >
            <div className={cn(ESTIMATE_ROW, 'bg-[color-mix(in_oklab,var(--statement-tint)_9%,var(--card))]')}>
                <h4 className={cn(LABEL_CELL, 'h-12 gap-2.5 py-0 font-display text-base font-bold text-heading')}>
                    <span aria-hidden="true" className={cn('flex size-7 shrink-0 items-center justify-center rounded-lg shadow-md', STATEMENT_TONES[tone].icon)}>
                        <Icon className="size-4" strokeWidth={2.25} />
                    </span>
                    <span className="truncate">{title}</span>
                    {doneShare !== null && (
                        <span className="shrink-0 rounded-full bg-card px-2 py-0.5 text-xs font-bold text-[color-mix(in_oklab,var(--statement-tint)_75%,var(--foreground))] tabular-nums ring-1 ring-[color-mix(in_oklab,var(--statement-tint)_25%,var(--card))]">
                            {t('propertyPayments.summary.estimates.doneShare', { percent: doneShare })}
                        </span>
                    )}
                </h4>
                {columns.map((column) => (
                    <span
                        key={column}
                        className={cn(
                            AMOUNT_CELL,
                            'h-12 px-3 py-0 text-xs font-bold tracking-[0.05em] text-[color-mix(in_oklab,var(--statement-tint)_70%,var(--foreground))] uppercase',
                        )}
                    >
                        {column}
                    </span>
                ))}
            </div>
            <dl className="flex flex-col">
                {lines.map((line) => (
                    <div key={line.key} className={cn(ESTIMATE_ROW, 'text-sm even:bg-[color-mix(in_oklab,var(--foreground)_2.2%,var(--card))]')}>
                        <dt className={cn(LABEL_CELL, 'text-foreground/85')} title={line.detail ?? undefined}>
                            <span className="truncate">{line.label}</span>
                            {line.note && <span className="ms-2 shrink-0 text-xs font-medium text-gold-ink">{line.note}</span>}
                        </dt>
                        <dd className="contents">
                            {amountCell(line.amount, 'font-semibold')}
                            {amountCell(line.done, 'text-foreground/75')}
                            {amountCell(Math.round((line.amount - line.done) * 100) / 100, line.amount - line.done > 0 && 'font-semibold text-gold-ink')}
                        </dd>
                    </div>
                ))}
            </dl>
            <div aria-hidden="true" className="flex-1" />
            <dl>
                <div
                    className={cn(
                        ESTIMATE_ROW,
                        'border-t border-[color-mix(in_oklab,var(--statement-tint)_20%,var(--card))] bg-[color-mix(in_oklab,var(--statement-tint)_10%,var(--card))] text-heading',
                    )}
                >
                    <dt className={cn(LABEL_CELL, 'py-3 text-sm font-bold')}>{totalLabel}</dt>
                    <dd className="contents">
                        {amountCell(estimate.total, 'py-3 font-display text-[1.0625rem] font-extrabold tracking-[-0.01em]')}
                        {amountCell(estimate.done, 'py-3 font-semibold')}
                        {amountCell(estimate.left, cn('py-3 font-display font-extrabold', estimate.left > 0 ? 'text-gold-ink' : 'text-success'))}
                    </dd>
                </div>
            </dl>
        </div>
    );
}

/**
 * What the period is expected to bring in and take out, whenever it is
 * paid, side by side, each with how much is done and still to come, and
 * what the two are expected to leave (not for a camp boss, who sees none
 * of the landlord's rent).
 */
function Estimates({ estimates, periodLabel, currency, className }) {
    const { t } = useTranslation();
    const words = (key, values) => t(`propertyPayments.summary.estimates.${key}`, values);
    const line = (side, key, extra = {}) =>
        estimates[side].lines[key] && {
            key,
            label: words(`${side}.${key}`),
            detail: words(`${side}.${key}Detail`, { period: periodLabel }),
            amount: estimates[side].lines[key].amount,
            done: estimates[side].lines[key].done,
            ...extra,
        };
    const { guessed } = estimates.out.lines.utilities;
    const isShort = estimates.net !== null && estimates.net < 0;

    return (
        <div className={cn('flex flex-col gap-4', className)}>
            <div className="flex items-center gap-2">
                <CalendarClockIcon aria-hidden="true" className="size-5 text-brand-royal dark:text-brand-cyan" />
                <h3 className="font-display text-base font-bold text-heading">{words('title', { period: periodLabel })}</h3>
                <InfoTip text={words('description', { period: periodLabel })} />
            </div>
            <div className="grid gap-4 lg:grid-cols-2 lg:gap-5">
                <EstimateSheet
                    tone="brand"
                    icon={ArrowDownLeftIcon}
                    title={words('in.title')}
                    columns={[words('expected'), words('received'), words('toCome')]}
                    estimate={estimates.in}
                    lines={[line('in', 'contractRent'), line('in', 'shortTermRent'), line('in', 'propertyIncome')]}
                    totalLabel={words('in.total')}
                    currency={currency}
                />
                <EstimateSheet
                    tone="gold"
                    icon={ArrowUpRightIcon}
                    title={words('out.title')}
                    columns={[words('expected'), words('paid'), words('toPay')]}
                    estimate={estimates.out}
                    lines={[
                        line('out', 'landlord'),
                        line('out', 'contracts'),
                        line('out', 'utilities', { note: guessed > 0 ? words('out.guessed', { count: guessed }) : null }),
                        line('out', 'bills'),
                        line('out', 'others'),
                    ].filter(Boolean)}
                    totalLabel={words('out.total')}
                    currency={currency}
                />
            </div>
            {estimates.net !== null && (
                <div
                    style={{ '--net-tint': isShort ? '#dc2626' : '#2554c7' }}
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-[color-mix(in_oklab,var(--net-tint)_7%,var(--card))] px-4 py-3 ring-1 ring-[color-mix(in_oklab,var(--net-tint)_20%,var(--card))] ring-inset"
                >
                    <ScaleIcon aria-hidden="true" className={cn('size-5 shrink-0', isShort ? 'text-red-600' : 'text-brand-royal dark:text-brand-cyan')} />
                    <div className="flex min-w-0 flex-1 flex-col">
                        <span className="font-display text-base font-bold text-heading">{words(isShort ? 'short' : 'net', { period: periodLabel })}</span>
                        <span className="text-[0.8125rem] text-slate-600 tabular-nums dark:text-muted-foreground">
                            <MoneyText
                                currency={currency}
                                text={(money) => words('formula', { in: money(estimates.in.total), out: money(estimates.out.total) })}
                            />
                        </span>
                    </div>
                    <span
                        className={cn(
                            'font-display text-2xl font-extrabold tracking-[-0.02em] tabular-nums',
                            isShort ? 'text-red-600 dark:text-red-300' : 'text-brand-royal dark:text-brand-cyan',
                        )}
                    >
                        {isShort ? '−' : ''}
                        <Money value={Math.abs(estimates.net)} currency={currency} />
                    </span>
                </div>
            )}
        </div>
    );
}

/**
 * The period's three statements side by side: the camp boss's cash, what
 * was collected, less the bills paid out of it, less what was already
 * handed over, with anything from before brought forward and what the
 * camp boss kept at the last handover, leaves what is to hand over (or,
 * below nothing, what the company owes back); the income by cheque,
 * transfer and cash, and the property's own income; and the
 * expenses to the landlord, the contractors and on bills.
 */
function Statements({ summary, periodLabel, currency, className }) {
    const { t, formatDate } = useTranslation();
    const { campBoss, income, expenses } = summary;
    const words = (key, values) => t(`propertyPayments.summary.${key}`, values);
    const isOwed = campBoss.toHandOver < 0;

    return (
        <div className={cn('grid gap-4 lg:grid-cols-3 lg:gap-5 [&>*]:overflow-hidden [&>*]:rounded-xl', className)}>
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
                    // Left with the camp boss at the last handover for the next expenses (or, below nothing, still owed to them): due again.
                    campBoss.kept !== 0 && {
                        key: 'kept',
                        label: words(campBoss.kept > 0 ? 'campBoss.kept' : 'campBoss.keptOwed'),
                        detail: campBoss.keptOn ? words('campBoss.keptDetail', { date: formatDate(campBoss.keptOn) }) : null,
                        amount: campBoss.kept,
                    },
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
                        note: income.notVerified > 0 ? <MoneyText currency={currency} text={(money) => words('income.notVerified', { amount: money(income.notVerified) })} /> : null,
                        detail: income.notVerified > 0 ? words('income.notVerifiedDetail') : null,
                        amount: income.transfers,
                    },
                    { key: 'cash', label: words('income.cash'), amount: income.cash },
                    { key: 'propertyIncome', label: words('income.propertyIncome'), detail: words('income.propertyIncomeDetail'), amount: income.propertyIncome },
                    // Only for a company that counts its extra payments as revenue: each kind on its own line.
                    ...['commissions', 'deposits', 'extraIncome']
                        .filter((key) => income[key] !== undefined)
                        .map((key) => ({ key, label: words(`income.${key}`), detail: words(`income.${key}Detail`), amount: income[key] })),
                ]}
                total={{ label: words('income.total'), amount: income.total, className: 'text-success' }}
            />
            <Statement
                tone="gold"
                icon={ArrowUpRightIcon}
                title={words('expenses.title')}
                currency={currency}
                lines={[
                    // Left out for a camp boss, who sees nothing of the landlord's side.
                    expenses.landlord !== undefined && { key: 'landlord', label: words('expenses.landlord'), amount: expenses.landlord },
                    { key: 'contracts', label: words('expenses.contracts'), detail: words('expenses.contractsDetail'), amount: expenses.contracts },
                    { key: 'utilities', label: words('expenses.utilities'), amount: expenses.utilities },
                    { key: 'bills', label: words('expenses.bills'), amount: expenses.bills },
                    { key: 'others', label: words('expenses.others'), amount: expenses.others },
                    expenses.extraPaidOut !== undefined && {
                        key: 'extraPaidOut',
                        label: words('expenses.extraPaidOut'),
                        detail: words('expenses.extraPaidOutDetail'),
                        amount: expenses.extraPaidOut,
                    },
                ].filter(Boolean)}
                total={{ label: words('expenses.total'), amount: expenses.total, className: 'text-gold-ink' }}
            />
        </div>
    );
}

/**
 * The profit or loss the period leaves, as a tinted band: its icon, its
 * name with income less expenses under it, and the amount. `compact` is
 * the slimmer band of the bar stuck to the bottom of the screen;
 * `children` sit at its end, such as the button that opens the summary.
 */
function ProfitLine({ summary, periodLabel, currency, compact = false, children, className }) {
    const { t } = useTranslation();
    const { income, expenses, profit } = summary;
    const words = (key, values) => t(`propertyPayments.summary.${key}`, values);
    const isLoss = profit < 0;

    return (
        <div
            style={{ '--profit-tint': isLoss ? '#dc2626' : '#059669' }}
            className={cn(
                'flex flex-wrap items-center gap-x-4 gap-y-2 bg-[color-mix(in_oklab,var(--profit-tint)_8%,var(--card))]',
                compact ? 'px-4 py-3 sm:px-5' : 'px-4 py-4 sm:px-6',
                className,
            )}
        >
            <div className="flex min-w-0 flex-1 items-center gap-3.5">
                <span
                    aria-hidden="true"
                    className={cn(
                        'flex shrink-0 items-center justify-center rounded-xl text-white shadow-md',
                        compact ? 'size-10' : 'size-11',
                        isLoss ? 'bg-red-600 shadow-red-600/30' : 'bg-emerald-600 shadow-emerald-600/30',
                    )}
                >
                    {isLoss ? <TrendingDownIcon className="size-5" /> : <TrendingUpIcon className="size-5" />}
                </span>
                <div className="flex min-w-0 flex-col">
                    <span className={cn('truncate font-display font-bold text-heading', compact ? 'text-base' : 'text-[1.0625rem]')}>
                        {words(isLoss ? 'loss' : 'profit', { period: periodLabel })}
                    </span>
                    <span className="truncate text-[0.8125rem] text-slate-600 tabular-nums dark:text-muted-foreground">
                        <MoneyText currency={currency} text={(money) => words('formula', { income: money(income.total), expenses: money(expenses.total) })} />
                    </span>
                </div>
            </div>
            <span
                className={cn(
                    'font-display font-extrabold tracking-[-0.03em] tabular-nums',
                    compact ? 'text-2xl' : 'text-[1.75rem] sm:text-[2rem]',
                    isLoss ? 'text-red-600 dark:text-red-300' : 'text-emerald-700 dark:text-emerald-300',
                )}
            >
                {isLoss ? '−' : ''}
                <Money value={Math.abs(profit)} currency={currency} />
            </span>
            {children}
        </div>
    );
}

/**
 * Under both sides, the period in short, laid out like a spreadsheet: the
 * three statements, then, as the last row, the profit or loss they leave
 * (not shown to a camp boss, for whom the server sends none).
 * `handover` is the admin's button to confirm the cash, by the title, and
 * `id` lets the bar stuck to the bottom of the screen know when the full
 * summary has come into view.
 */
export default function PeriodSummary({ id, summary, periodLabel, currency, handover }) {
    const { t } = useTranslation();
    const titleId = useId();
    const words = (key, values) => t(`propertyPayments.summary.${key}`, values);

    return (
        <section
            id={id}
            aria-labelledby={titleId}
            className="scroll-mt-40 overflow-hidden rounded-2xl bg-card shadow-(--elevated-shadow) ring-1 ring-slate-200/80 dark:ring-white/10"
        >
            <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-5">
                <div className="flex min-w-0 items-center gap-4">
                    <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-md shadow-brand-royal/30">
                        <SigmaIcon className="size-5.5" />
                    </span>
                    <h2 id={titleId} className="flex flex-wrap items-center gap-2 font-display text-lg font-extrabold tracking-[-0.02em] text-heading sm:text-[1.25rem]">
                        {words('title', { period: periodLabel })}
                        <InfoTip text={words('description', { period: periodLabel })} />
                    </h2>
                </div>
                {handover && <div className="flex shrink-0 items-center gap-2">{handover}</div>}
            </div>

            {summary.estimates && <Estimates estimates={summary.estimates} periodLabel={periodLabel} currency={currency} className="px-4 pb-6 sm:px-6" />}

            {summary.estimates && (
                <div className="flex items-center gap-2 px-4 pb-4 sm:px-6">
                    <SigmaIcon aria-hidden="true" className="size-5 text-emerald-600" />
                    <h3 className="font-display text-base font-bold text-heading">{words('actualTitle', { period: periodLabel })}</h3>
                </div>
            )}
            <Statements summary={summary} periodLabel={periodLabel} currency={currency} className="px-4 pb-5 sm:px-6" />

            {summary.profit !== null && (
                <ProfitLine
                    summary={summary}
                    periodLabel={periodLabel}
                    currency={currency}
                    className="border-t border-[color-mix(in_oklab,var(--profit-tint)_22%,var(--card))]"
                />
            )}
        </section>
    );
}

/**
 * The period's profit or loss on a slim bar stuck flush to the bottom of
 * the screen, both sides together, so it is always in sight while the lists
 * are read. Its button opens the three statements above it. Once the full
 * summary (`targetId`) at the foot of the page comes into view, the bar
 * steps aside. It takes no room on the page.
 */
export function StickySummary({ summary, periodLabel, currency, targetId }) {
    const { t } = useTranslation();
    const panelId = useId();
    const [isOpen, setIsOpen] = useState(false);
    const [isTargetInView, setIsTargetInView] = useState(false);

    useEffect(() => {
        const target = document.getElementById(targetId);

        if (!target || typeof IntersectionObserver === 'undefined') {
            return undefined;
        }

        const observer = new IntersectionObserver(
            ([entry]) => {
                setIsTargetInView(entry.isIntersecting);

                if (entry.isIntersecting) {
                    setIsOpen(false);
                }
            },
            { threshold: 0.2 },
        );
        observer.observe(target);

        return () => observer.disconnect();
    }, [targetId]);

    // A camp boss is shown no profit, so there is no bar.
    if (summary.profit === null) {
        return null;
    }

    return (
        <div className="sticky bottom-0 z-20 -mt-5 h-0">
            <div
                className={cn(
                    'absolute inset-x-0 bottom-0 transition-[opacity,translate,visibility] duration-300',
                    isTargetInView && 'invisible translate-y-4 opacity-0',
                )}
            >
                <div className="overflow-hidden rounded-t-2xl bg-card shadow-[0_-10px_32px_-12px_rgb(15_23_42/0.3)] ring-1 ring-slate-200 dark:ring-white/10">
                    {isOpen && (
                        <div id={panelId} className="max-h-[60vh] overflow-y-auto border-b border-slate-200/80 p-3 animate-in duration-200 fade-in slide-in-from-bottom-2 sm:p-4 dark:border-white/10">
                            <Statements summary={summary} periodLabel={periodLabel} currency={currency} />
                        </div>
                    )}
                    {/* Room at the end for the help button that floats in the corner. */}
                    <ProfitLine summary={summary} periodLabel={periodLabel} currency={currency} compact className="pe-16 sm:pe-20">
                        <Button variant="soft" className="h-9" aria-expanded={isOpen} aria-controls={isOpen ? panelId : undefined} onClick={() => setIsOpen((open) => !open)}>
                            {t(`propertyPayments.summary.${isOpen ? 'hide' : 'show'}`)}
                            <ChevronUpIcon data-icon="inline-end" className={cn('transition-transform duration-200', isOpen && 'rotate-180')} />
                        </Button>
                    </ProfitLine>
                </div>
            </div>
        </div>
    );
}
