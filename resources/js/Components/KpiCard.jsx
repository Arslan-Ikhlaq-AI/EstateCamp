import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { ArrowUpRightIcon } from 'lucide-react';

/** Each figure in its own colour, washed over the card like the columns of the attention board. */
const TONES = {
    royal: {
        card: 'from-blue-100 via-blue-50/60 dark:from-brand-cyan/20 dark:via-brand-cyan/5',
        tile: 'bg-brand-royal text-white shadow-brand-royal/35 dark:bg-brand-cyan dark:text-brand-navy',
        label: 'text-brand-royal dark:text-brand-cyan',
        arrow: 'text-brand-royal group-hover/kpi:bg-brand-royal dark:text-brand-cyan dark:group-hover/kpi:bg-brand-cyan dark:group-hover/kpi:text-brand-navy',
        track: 'bg-blue-200/60 dark:bg-white/10',
        bar: 'from-brand-cyan to-brand-royal dark:from-brand-cyan dark:to-brand-cyan',
    },
    violet: {
        card: 'from-violet-100 via-violet-50/60 dark:from-violet-400/20 dark:via-violet-400/5',
        tile: 'bg-violet-600 text-white shadow-violet-600/35',
        label: 'text-violet-700 dark:text-violet-300',
        arrow: 'text-violet-700 group-hover/kpi:bg-violet-600 dark:text-violet-300',
        track: 'bg-violet-200/60 dark:bg-white/10',
        bar: 'from-violet-400 to-violet-600',
    },
    emerald: {
        card: 'from-emerald-100 via-emerald-50/60 dark:from-emerald-400/20 dark:via-emerald-400/5',
        tile: 'bg-emerald-600 text-white shadow-emerald-600/35',
        label: 'text-emerald-700 dark:text-emerald-300',
        arrow: 'text-emerald-700 group-hover/kpi:bg-emerald-600 dark:text-emerald-300',
        track: 'bg-emerald-200/60 dark:bg-white/10',
        bar: 'from-emerald-400 to-emerald-600',
    },
    amber: {
        card: 'from-amber-100 via-amber-50/60 dark:from-amber-400/20 dark:via-amber-400/5',
        tile: 'bg-amber-500 text-white shadow-amber-500/35',
        label: 'text-amber-800 dark:text-amber-300',
        arrow: 'text-amber-800 group-hover/kpi:bg-amber-500 dark:text-amber-300',
        track: 'bg-amber-200/60 dark:bg-white/10',
        bar: 'from-amber-300 to-amber-500',
    },
    red: {
        card: 'from-red-100 via-red-50/60 dark:from-red-400/20 dark:via-red-400/5',
        tile: 'bg-red-600 text-white shadow-red-600/35',
        label: 'text-red-700 dark:text-red-300',
        arrow: 'text-red-700 group-hover/kpi:bg-red-600 dark:text-red-300',
        track: 'bg-red-200/60 dark:bg-white/10',
        bar: 'from-red-400 to-red-600',
    },
};

/**
 * One headline figure washed in its colour: its icon and name, the number
 * large, a meter when it is a share of something, and what it counts, with
 * an optional `badge` in the corner (at the foot on a phone), such as its
 * change. With `href` the whole card is a
 * link. `compact` keeps it low, for a page whose chart should show under it
 * without scrolling.
 */
export default function KpiCard({ href, icon: Icon, tone, label, value, meter, detail, badge, compact = false }) {
    const colours = TONES[tone];
    const Root = href ? Link : 'div';

    return (
        <Root
            {...(href && { href })}
            className={cn(
                'group/kpi relative isolate flex min-w-0 flex-col overflow-hidden rounded-2xl bg-card bg-linear-to-br to-card p-4 shadow-(--elevated-shadow) ring-1 ring-slate-900/[0.06] rtl:bg-linear-to-bl dark:ring-border',
                !compact && 'sm:p-5',
                href &&
                    'transition-[translate,box-shadow] duration-300 outline-none hover:-translate-y-0.5 hover:shadow-(--elevated-shadow-hover) focus-visible:ring-3 focus-visible:ring-ring/50',
                colours.card,
            )}
        >
            {/* The icon again, large and faint, as the card's texture. */}
            <Icon aria-hidden="true" strokeWidth={1.5} className={cn('absolute -end-5 -bottom-6 -z-10 size-28 -rotate-12 opacity-[0.08] sm:size-32', colours.label)} />

            <span className="flex items-center gap-3">
                <span aria-hidden="true" className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl shadow-md', !compact && 'sm:size-11', colours.tile)}>
                    <Icon className={cn('size-[1.125rem]', !compact && 'sm:size-5')} />
                </span>
                <span className={cn('min-w-0 flex-1 font-display text-[0.875rem] leading-tight font-extrabold tracking-[-0.015em]', compact ? 'sm:text-[0.9375rem]' : 'sm:text-base', colours.label)}>{label}</span>
                {badge && <span className="hidden shrink-0 sm:flex">{badge}</span>}
                {href && (
                    <span aria-hidden="true" className={cn('hidden size-8 shrink-0 items-center justify-center rounded-full bg-white/80 transition-colors group-hover/kpi:text-white sm:flex xl:hidden 2xl:flex dark:bg-white/10', colours.arrow)}>
                        <ArrowUpRightIcon className="size-4 rtl:-scale-x-100" />
                    </span>
                )}
            </span>

            <span
                className={cn(
                    'min-w-0 font-display text-[1.25rem] font-extrabold tracking-[-0.035em] text-heading tabular-nums',
                    compact ? 'mt-3 leading-tight sm:text-[1.625rem]' : 'mt-4 leading-none sm:mt-5 sm:text-[1.875rem]',
                )}
            >
                {value}
            </span>

            {meter !== undefined && (
                <span aria-hidden="true" className={cn('mt-3.5 block h-2 overflow-hidden rounded-full', colours.track)}>
                    <span
                        className={cn('block h-full rounded-full bg-linear-to-r transition-[width] duration-700 rtl:bg-linear-to-l', colours.bar)}
                        style={{ width: `${Math.min(Math.max(meter, 0), 100)}%` }}
                    />
                </span>
            )}

            <span
                className={cn(
                    'mt-auto text-xs leading-snug font-medium text-pretty text-slate-600 dark:text-muted-foreground',
                    compact ? 'pt-1.5' : 'pt-3',
                )}
            >
                {detail}
                {badge && <span className="mt-1 flex sm:hidden">{badge}</span>}
            </span>
        </Root>
    );
}
