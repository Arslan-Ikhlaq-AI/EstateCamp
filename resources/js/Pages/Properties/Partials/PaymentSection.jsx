import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { InfoIcon, UserRoundIcon } from 'lucide-react';
import { useId } from 'react';

/**
 * The icon tile of each kind of section: soft tints, as on the dashboard's
 * figure cards and the website's feature tiles.
 */
export const SECTION_TONES = {
    brand: 'bg-blue-50 text-brand-blue ring-brand-blue/10 dark:bg-brand-cyan/10 dark:text-brand-cyan dark:ring-brand-cyan/15',
    violet: 'bg-violet-50 text-violet-600 ring-violet-500/15 dark:bg-violet-400/10 dark:text-violet-300 dark:ring-violet-400/15',
    emerald: 'bg-emerald-50 text-emerald-600 ring-emerald-500/15 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/15',
    gold: 'bg-amber-50 text-amber-600 ring-amber-500/15 dark:bg-amber-400/10 dark:text-amber-300 dark:ring-amber-400/15',
    orange: 'bg-orange-50 text-orange-600 ring-orange-500/15 dark:bg-orange-400/10 dark:text-orange-300 dark:ring-orange-400/15',
    slate: 'bg-slate-100 text-slate-600 ring-slate-500/15 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10',
};

/**
 * A summary figure by meaning: money in hand in green, waiting in gold,
 * gone wrong or still owed in red, totals on the brand cyan. A figure at
 * nothing reads muted, whatever it means.
 */
const FIGURE_TONES = {
    brand: { tile: 'bg-brand-cyan/[0.06] ring-brand-cyan/20', value: 'text-foreground', icon: 'text-brand-ink' },
    success: { tile: 'bg-success/[0.06] ring-success/20', value: 'text-success', icon: 'text-success' },
    gold: { tile: 'bg-gold/10 ring-gold/30', value: 'text-gold-ink', icon: 'text-gold-ink' },
    danger: { tile: 'bg-destructive/[0.05] ring-destructive/20', value: 'text-destructive', icon: 'text-destructive' },
    muted: { tile: 'bg-muted/60 ring-foreground/[0.06]', value: 'text-foreground', icon: 'text-muted-foreground' },
};

/**
 * The dot before each figure of a one-line summary, by the same meanings.
 */
const SUMMARY_DOTS = {
    brand: 'bg-brand-cyan',
    success: 'bg-success',
    gold: 'bg-gold',
    danger: 'bg-destructive',
    muted: 'bg-muted-foreground/40',
};

const GRID_COLUMNS = { 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4', 5: 'sm:grid-cols-3 xl:grid-cols-5', 6: 'sm:grid-cols-3 xl:grid-cols-6' };

/**
 * One summary figure: an amount of money, or a plain `number` of items.
 */
function Figure({ figure, currency }) {
    const { formatCurrency, formatNumber } = useTranslation();
    const { icon: Icon, label, amount, number, detail } = figure;
    const value = amount === undefined ? formatNumber(number) : formatCurrency(amount, currency);
    const tone = FIGURE_TONES[(amount ?? number) === 0 ? 'muted' : figure.tone];

    return (
        <div className={cn('flex min-w-0 flex-col gap-1 rounded-xl px-3.5 py-3 ring-1 ring-inset sm:px-4', tone.tile)}>
            <dt className="flex min-w-0 items-start gap-1.5 text-xs leading-4 font-medium text-muted-foreground">
                {Icon && <Icon aria-hidden="true" className={cn('size-3.5 shrink-0 translate-y-px', tone.icon)} />}
                <span className="line-clamp-2 sm:truncate">{label}</span>
            </dt>
            <dd title={value} className={cn('truncate font-display text-lg font-extrabold tracking-[-0.02em] tabular-nums sm:text-xl', tone.value)}>
                {value}
            </dd>
            {detail && <dd className="text-xs text-pretty text-muted-foreground">{detail}</dd>}
        </div>
    );
}

/**
 * A small ⓘ that shows a longer explanation on hover or focus, so the page
 * stays clean while the help is one step away. `label` names it for
 * screen readers.
 */
export function InfoTip({ text, label, side = 'top' }) {
    const { t } = useTranslation();

    return (
        <Tooltip>
            <TooltipTrigger
                render={
                    <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={label ?? t('propertyPayments.moreInfo')}
                        className="size-6 text-muted-foreground hover:text-foreground"
                    />
                }
            >
                <InfoIcon />
            </TooltipTrigger>
            <TooltipContent side={side} className="max-w-sm text-pretty">
                {text}
            </TooltipContent>
        </Tooltip>
    );
}

/**
 * A section's figures in one quiet line under its title, each with a
 * coloured dot: an amount of money to the fils, so it adds up with the
 * list's total, or a plain `number` of items.
 */
function SummaryLine({ items, currency }) {
    const { formatMoney, formatNumber } = useTranslation();

    return (
        <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8125rem]">
            {items.map(({ label, amount, number, tone }) => {
                const value = amount === undefined ? number : amount;

                return (
                    <div key={label} className="flex items-center gap-1.5">
                        <span aria-hidden="true" className={cn('size-1.5 rounded-full', SUMMARY_DOTS[value === 0 ? 'muted' : tone])} />
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd className={cn('font-semibold tabular-nums', value === 0 ? 'text-muted-foreground' : 'text-heading')}>
                            {amount === undefined ? formatNumber(number) : formatMoney(amount, currency)}
                        </dd>
                    </div>
                );
            })}
        </dl>
    );
}

/**
 * A numbered part of the payments page: its icon, title, who looks after
 * it and what it holds, its own summary figures and its actions, then its
 * lists. `summary` puts the figures in one quiet line under the title
 * instead of the tiles, and `info` tucks the explanation behind an ⓘ by
 * the title instead of a paragraph.
 */
export default function PaymentSection({ number, tone, icon: Icon, title, owner, description, info, summary, actions, figures, currency, children }) {
    const id = useId();

    return (
        <section aria-labelledby={`${id}-title`} className="overflow-hidden rounded-2xl bg-card shadow-(--card-shadow) ring-1 ring-foreground/[0.08]">
            <div className={cn('flex flex-col gap-5 p-4', summary ? 'sm:px-6 sm:py-5' : 'sm:p-6')}>
                <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                    <div className="flex min-w-0 items-start gap-3.5">
                        <span
                            aria-hidden="true"
                            className={cn('relative flex size-10 shrink-0 items-center justify-center rounded-xl ring-1', SECTION_TONES[tone])}
                        >
                            <Icon className="size-5" />
                            {number !== undefined && (
                                <span className="absolute -end-1.5 -top-1.5 flex size-[1.125rem] items-center justify-center rounded-full bg-card text-[0.625rem] font-bold text-heading shadow-xs ring-1 ring-foreground/10">
                                    {number}
                                </span>
                            )}
                        </span>
                        <div className="flex min-w-0 flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                <h2 id={`${id}-title`} className="font-display text-lg font-bold tracking-[-0.02em] text-heading sm:text-[1.1875rem]">
                                    {title}
                                </h2>
                                {owner && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-card px-2.5 text-xs leading-6 font-medium text-muted-foreground ring-1 ring-border">
                                        <UserRoundIcon aria-hidden="true" className="size-3.5" />
                                        {owner}
                                    </span>
                                )}
                                {info && <InfoTip text={info} />}
                            </div>
                            {description && <p className="max-w-3xl text-[0.875rem] text-pretty text-muted-foreground">{description}</p>}
                            {summary && <SummaryLine items={summary} currency={currency} />}
                        </div>
                    </div>
                    {actions && <div className="flex flex-wrap items-center gap-2 md:shrink-0 md:justify-end">{actions}</div>}
                </div>

                {figures && (
                    <dl className={cn('grid grid-cols-2 gap-2.5 sm:gap-3', GRID_COLUMNS[figures.length])}>
                        {figures.map((figure) => (
                            <Figure key={figure.label} figure={figure} currency={currency} />
                        ))}
                    </dl>
                )}
            </div>

            {children && <div className="flex flex-col divide-y divide-foreground/[0.05] border-t border-foreground/[0.05]">{children}</div>}
        </section>
    );
}

/**
 * A titled list within a section, such as the cheques or the receipts,
 * like one sheet of a workbook: its name, how many rows it has, an ⓘ with
 * the `hint` and any `actions` on the right, then the list.
 */
export function SectionPart({ title, count, hint, actions, children }) {
    const { formatNumber } = useTranslation();

    return (
        <div className="flex flex-col">
            <div className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 sm:px-6">
                <h3 className="flex items-center gap-2 font-display text-[0.9375rem] font-bold tracking-[-0.01em] text-heading">
                    {title}
                    {count !== undefined && (
                        <span className="rounded-full bg-foreground/[0.07] px-2 text-xs leading-5 font-semibold text-muted-foreground tabular-nums">{formatNumber(count)}</span>
                    )}
                    {hint && <InfoTip text={hint} />}
                </h3>
                {actions}
            </div>
            {children}
        </div>
    );
}

/**
 * What a list within a section says when it has nothing to show.
 */
export function SectionEmpty({ children }) {
    return <p className="border-t px-4 py-6 text-center text-[0.8125rem] text-muted-foreground sm:px-6">{children}</p>;
}
