import Money from '@/Components/Money';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { InfoIcon, UserRoundIcon } from 'lucide-react';
import { createContext, useContext, useId } from 'react';

/**
 * Each kind of section in its own colour: a solid icon tile, as on the
 * figure cards of the list pages, and the hue (`tint`) that washes the
 * section's header band, its chips and its tables' header and totals rows.
 */
export const SECTION_TONES = {
    brand: 'bg-brand-royal text-white shadow-brand-royal/30 dark:bg-brand-cyan dark:text-brand-navy',
    violet: 'bg-violet-600 text-white shadow-violet-600/30',
    emerald: 'bg-emerald-600 text-white shadow-emerald-600/30',
    gold: 'bg-amber-500 text-white shadow-amber-500/30',
    orange: 'bg-orange-500 text-white shadow-orange-500/30',
    slate: 'bg-slate-600 text-white shadow-slate-600/30',
};

const SECTION_TINTS = {
    brand: '#2554c7',
    violet: '#7c3aed',
    emerald: '#059669',
    gold: '#d97706',
    orange: '#ea580c',
    slate: '#475569',
};

/**
 * The section's colour, for the chips of its parts.
 */
const SectionToneContext = createContext('brand');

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
 * Each figure of a one-line summary as a white chip on the section's band:
 * a coloured dot, the label, and the amount in the figure's colour.
 */
const SUMMARY_CHIPS = {
    brand: { dot: 'bg-brand-blue', value: 'text-brand-royal dark:text-brand-cyan' },
    success: { dot: 'bg-emerald-500', value: 'text-emerald-700 dark:text-emerald-300' },
    gold: { dot: 'bg-amber-500', value: 'text-amber-700 dark:text-amber-300' },
    danger: { dot: 'bg-red-500', value: 'text-red-600 dark:text-red-300' },
    muted: { dot: 'bg-slate-300 dark:bg-white/20', value: 'text-muted-foreground' },
};

const GRID_COLUMNS = { 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4', 5: 'sm:grid-cols-3 xl:grid-cols-5', 6: 'sm:grid-cols-3 xl:grid-cols-6' };

/**
 * One summary figure: an amount of money, or a plain `number` of items.
 */
function Figure({ figure, currency }) {
    const { formatNumber } = useTranslation();
    const { icon: Icon, label, amount, number, detail } = figure;
    const value = amount === undefined ? formatNumber(number) : <Money value={amount} currency={currency} whole />;
    const tone = FIGURE_TONES[(amount ?? number) === 0 ? 'muted' : figure.tone];

    return (
        <div className={cn('flex min-w-0 flex-col gap-1 rounded-xl px-3.5 py-3 ring-1 ring-inset sm:px-4', tone.tile)}>
            <dt className="flex min-w-0 items-start gap-1.5 text-xs leading-4 font-medium text-muted-foreground">
                {Icon && <Icon aria-hidden="true" className={cn('size-3.5 shrink-0 translate-y-px', tone.icon)} />}
                <span className="line-clamp-2 sm:truncate">{label}</span>
            </dt>
            <dd className={cn('truncate font-display text-lg font-extrabold tracking-[-0.02em] tabular-nums sm:text-xl', tone.value)}>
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
 * A section's figures in one line under its title, each a white chip
 * with a coloured dot: an amount of money to the fils, so it adds up with
 * the list's total, or a plain `number` of items.
 */
function SummaryLine({ items, currency }) {
    const { formatNumber } = useTranslation();

    return (
        <dl className="flex flex-wrap items-center gap-2 text-[0.875rem]">
            {items.map(({ label, amount, number, tone }) => {
                const value = amount === undefined ? number : amount;
                const chip = SUMMARY_CHIPS[value === 0 ? 'muted' : tone];

                return (
                    <div
                        key={label}
                        className="flex items-center gap-2 rounded-full bg-card px-3.5 py-1.5 shadow-[0_1px_3px_rgb(15_23_42/0.08)] ring-1 ring-slate-200 dark:bg-white/5 dark:ring-white/10"
                    >
                        <span aria-hidden="true" className={cn('size-2.5 rounded-full', chip.dot)} />
                        <dt className="font-semibold text-slate-600 dark:text-muted-foreground">{label}</dt>
                        <dd className={cn('font-display text-base font-extrabold tracking-[-0.01em] tabular-nums', chip.value)}>{amount === undefined ? formatNumber(number) : <Money value={amount} currency={currency} />}</dd>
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
        <SectionToneContext.Provider value={tone}>
            <section
                aria-labelledby={`${id}-title`}
                style={{ '--section-tint': SECTION_TINTS[tone] }}
                className="overflow-hidden rounded-2xl bg-card shadow-(--elevated-shadow) ring-1 ring-[color-mix(in_oklab,var(--section-tint)_22%,var(--card))] dark:ring-white/10"
            >
                <div
                    className={cn(
                        'flex flex-col gap-4 bg-[color-mix(in_oklab,var(--section-tint)_9%,var(--card))] p-4 md:flex-row md:items-start md:justify-between',
                        summary ? 'sm:px-6 sm:py-5' : 'sm:p-6',
                        (children || figures) && 'border-b border-[color-mix(in_oklab,var(--section-tint)_20%,var(--card))]',
                    )}
                >
                    <div className="flex min-w-0 items-start gap-4">
                        <span aria-hidden="true" className={cn('relative flex size-11 shrink-0 items-center justify-center rounded-xl shadow-md', SECTION_TONES[tone])}>
                            <Icon className="size-5.5" />
                            {number !== undefined && (
                                <span className="absolute -end-2 -top-2 flex size-5 items-center justify-center rounded-full bg-card text-[0.6875rem] font-extrabold text-heading shadow-sm ring-2 ring-[color-mix(in_oklab,var(--section-tint)_35%,var(--card))]">
                                    {number}
                                </span>
                            )}
                        </span>
                        <div className="flex min-w-0 flex-col gap-2.5">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                <h2 id={`${id}-title`} className="font-display text-[1.125rem] font-extrabold tracking-[-0.025em] text-heading sm:text-[1.25rem]">
                                    {title}
                                </h2>
                                {owner && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-card px-2.5 text-[0.8125rem] leading-6 font-semibold text-[color-mix(in_oklab,var(--section-tint)_80%,var(--foreground))] ring-1 ring-[color-mix(in_oklab,var(--section-tint)_25%,var(--card))]">
                                        <UserRoundIcon aria-hidden="true" className="size-3.5" />
                                        {owner}
                                    </span>
                                )}
                                {info && <InfoTip text={info} />}
                            </div>
                            {description && <p className="max-w-3xl text-[0.875rem] text-pretty text-slate-600 dark:text-muted-foreground">{description}</p>}
                            {summary && <SummaryLine items={summary} currency={currency} />}
                        </div>
                    </div>
                    {actions && <div className="flex flex-wrap items-center gap-2 md:shrink-0 md:justify-end">{actions}</div>}
                </div>

                {figures && (
                    <dl className={cn('grid grid-cols-2 gap-2.5 p-4 sm:gap-3 sm:p-6', GRID_COLUMNS[figures.length])}>
                        {figures.map((figure) => (
                            <Figure key={figure.label} figure={figure} currency={currency} />
                        ))}
                    </dl>
                )}

                {children && <div className="flex flex-col divide-y divide-slate-200/70 dark:divide-white/10">{children}</div>}
            </section>
        </SectionToneContext.Provider>
    );
}

/**
 * A titled list within a section, such as the cheques or the receipts,
 * like one sheet of a workbook: its name, how many rows it has, an ⓘ with
 * the `hint` and any `actions` on the right, then the list.
 */
export function SectionPart({ title, count, hint, actions, children }) {
    const { formatNumber } = useTranslation();
    const tone = useContext(SectionToneContext);

    return (
        <div className="flex flex-col">
            <div className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 sm:px-6">
                <h3 className="flex items-center gap-2.5 font-display text-base font-bold tracking-[-0.01em] text-heading">
                    <span aria-hidden="true" className={cn('size-2 rounded-full shadow-none', SECTION_TONES[tone])} />
                    {title}
                    {count !== undefined && (
                        <span className="rounded-full bg-[color-mix(in_oklab,var(--section-tint,var(--color-brand-blue))_10%,var(--card))] px-2 text-[0.8125rem] leading-6 font-bold text-[color-mix(in_oklab,var(--section-tint,var(--color-brand-blue))_85%,var(--foreground))] tabular-nums">
                            {formatNumber(count)}
                        </span>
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
    return <p className="border-t px-4 py-6 text-center text-sm text-muted-foreground sm:px-6">{children}</p>;
}
