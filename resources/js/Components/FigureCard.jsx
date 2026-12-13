import { cn } from '@/lib/utils';

/**
 * Each figure in its own colour: a solid icon square, a border washed in
 * the same tone, a label in its darker shade and a meter in it.
 */
const TONES = {
    royal: {
        card: 'ring-blue-200/80 hover:ring-brand-blue/40 dark:ring-brand-cyan/20',
        icon: 'bg-brand-royal text-white shadow-brand-royal/30 dark:bg-brand-cyan dark:text-brand-navy',
        label: 'text-brand-royal dark:text-brand-cyan',
        track: 'bg-blue-100 dark:bg-brand-cyan/15',
        fill: 'bg-brand-royal dark:bg-brand-cyan',
    },
    violet: {
        card: 'ring-violet-200/80 hover:ring-violet-400/50 dark:ring-violet-400/20',
        icon: 'bg-violet-600 text-white shadow-violet-600/30',
        label: 'text-violet-700 dark:text-violet-300',
        track: 'bg-violet-100 dark:bg-violet-400/15',
        fill: 'bg-violet-600',
    },
    emerald: {
        card: 'ring-emerald-200/80 hover:ring-emerald-400/50 dark:ring-emerald-400/20',
        icon: 'bg-emerald-600 text-white shadow-emerald-600/30',
        label: 'text-emerald-700 dark:text-emerald-300',
        track: 'bg-emerald-100 dark:bg-emerald-400/15',
        fill: 'bg-emerald-500',
    },
    amber: {
        card: 'ring-amber-200/90 hover:ring-amber-400/60 dark:ring-amber-400/20',
        icon: 'bg-amber-500 text-white shadow-amber-500/30',
        label: 'text-amber-700 dark:text-amber-300',
        track: 'bg-amber-100 dark:bg-amber-400/15',
        fill: 'bg-amber-500',
    },
    sky: {
        card: 'ring-sky-200/80 hover:ring-sky-400/50 dark:ring-sky-400/20',
        icon: 'bg-sky-500 text-white shadow-sky-500/30',
        label: 'text-sky-700 dark:text-sky-300',
        track: 'bg-sky-100 dark:bg-sky-400/15',
        fill: 'bg-sky-500',
    },
    orange: {
        card: 'ring-orange-200/80 hover:ring-orange-400/50 dark:ring-orange-400/20',
        icon: 'bg-orange-500 text-white shadow-orange-500/30',
        label: 'text-orange-700 dark:text-orange-300',
        track: 'bg-orange-100 dark:bg-orange-400/15',
        fill: 'bg-orange-500',
    },
    red: {
        card: 'ring-red-200/80 hover:ring-red-400/50 dark:ring-red-400/20',
        icon: 'bg-red-600 text-white shadow-red-600/30',
        label: 'text-red-700 dark:text-red-300',
        track: 'bg-red-100 dark:bg-red-400/15',
        fill: 'bg-red-500',
    },
};

/**
 * A compact headline figure: icon and label on one line, the value, an
 * optional meter (0–100) in the figure's colour, any `children` (such as a
 * split bar and its legend), then a line of detail and an optional `badge`
 * at the foot. `labelExtra` sits after the label (such as a link arrow).
 */
export default function FigureCard({ icon: Icon, tone = 'royal', label, labelExtra, value, meter, detail, badge, children, className }) {
    const colours = TONES[tone];

    return (
        <article
            className={cn(
                'flex min-w-0 flex-col gap-2.5 rounded-2xl bg-card px-4 py-3.5 text-card-foreground shadow-(--elevated-shadow) ring-1 transition-[box-shadow] duration-300 hover:shadow-(--elevated-shadow-hover)',
                colours.card,
                className,
            )}
        >
            <div className="flex items-center gap-2.5">
                <span aria-hidden="true" className={cn('flex size-8 shrink-0 items-center justify-center rounded-[0.625rem] shadow-md', colours.icon)}>
                    <Icon className="size-4" />
                </span>
                <h3 className={cn('min-w-0 truncate text-[0.8125rem] font-bold tracking-[-0.005em]', colours.label)}>{label}</h3>
                {labelExtra}
            </div>
            <p className="truncate font-display text-[1.375rem] leading-7 font-extrabold tracking-[-0.03em] text-heading tabular-nums">{value}</p>
            {meter !== undefined && (
                <div aria-hidden="true" className={cn('h-2 overflow-hidden rounded-full', colours.track)}>
                    <div className={cn('h-full rounded-full', colours.fill)} style={{ width: `${Math.max(0, Math.min(100, meter))}%` }} />
                </div>
            )}
            {children && <div className="flex flex-col gap-2 [&_li]:text-xs">{children}</div>}
            {(detail || badge) && (
                <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1">
                    {detail && <p className="line-clamp-2 text-xs font-medium text-pretty text-slate-500 dark:text-muted-foreground">{detail}</p>}
                    {badge}
                </div>
            )}
        </article>
    );
}
