import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { FilterStrip, loadingClass } from './chartFilters';

/** Each tone's icon tile and the wash of its header, as the dashboard's cards. */
const TONES = {
    royal: { tile: 'bg-brand-royal shadow-brand-royal/30 dark:bg-brand-blue', header: 'from-blue-50 dark:from-blue-400/10' },
    sky: { tile: 'bg-sky-600 shadow-sky-600/30', header: 'from-sky-50 dark:from-sky-400/10' },
    emerald: { tile: 'bg-emerald-600 shadow-emerald-600/30', header: 'from-emerald-50 dark:from-emerald-400/10' },
    amber: { tile: 'bg-amber-500 shadow-amber-500/30', header: 'from-amber-50 dark:from-amber-400/10' },
    violet: { tile: 'bg-violet-600 shadow-violet-600/30', header: 'from-violet-50 dark:from-violet-400/10' },
};

/**
 * A chart's card: its icon, title, what it shows and its main `figures`
 * (`{ key, label, value }`) in a washed header, then its `filters`, the
 * chart, and `footer`, such as the legend. Cards side by side in a ChartRow
 * line the parts up with each other.
 */
export default function ChartCard({ icon: Icon, tone = 'royal', title, description, figures = [], filters, isLoading = false, footer, className, children }) {
    const { tile, header } = TONES[tone];

    return (
        <Card aria-busy={isLoading} className={cn('min-w-0 gap-0 py-0 lg:row-span-4 lg:grid lg:grid-rows-subgrid', className)}>
            <div className={cn('flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-b bg-linear-to-b to-card px-(--card-spacing) py-4', header)}>
                <div className="flex min-w-0 flex-1 basis-60 gap-3">
                    <span aria-hidden="true" className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl text-white shadow-md', tile)}>
                        <Icon className="size-[1.125rem]" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                        <h2 className="font-display text-[1.0625rem] leading-tight font-extrabold tracking-[-0.02em] text-heading">{title}</h2>
                        <p className="text-[0.8125rem] leading-snug text-pretty text-slate-600 dark:text-muted-foreground">{description}</p>
                    </div>
                </div>
                {figures.length > 0 && (
                    <dl className="flex flex-wrap gap-x-6 gap-y-2">
                        {figures.map((figure) => (
                            <div key={figure.key} className="flex flex-col">
                                <dt className="text-xs text-slate-600 dark:text-muted-foreground">{figure.label}</dt>
                                <dd className={cn('font-display text-[1.25rem] leading-tight font-extrabold tracking-[-0.03em] text-heading tabular-nums', figure.className)}>{figure.value}</dd>
                            </div>
                        ))}
                    </dl>
                )}
            </div>
            <FilterStrip>{filters}</FilterStrip>
            <div className={cn('px-(--card-spacing) pt-4', loadingClass(isLoading))}>{children}</div>
            <div className={cn('px-(--card-spacing) py-4', loadingClass(isLoading))}>{footer && <div className="border-t pt-3.5">{footer}</div>}</div>
        </Card>
    );
}

/** Cards in one row, lined up with each other. */
export function ChartRow({ className, children }) {
    return <div className={cn('grid gap-5 lg:gap-x-6 lg:gap-y-0', className)}>{children}</div>;
}

/** What each colour is, with what it comes to: `items` are `{ key, color, label, value }`. */
export function SeriesLegend({ items }) {
    return (
        <ul className="flex flex-wrap gap-x-5 gap-y-2 text-[0.8125rem]">
            {items.map((item) => (
                <li key={item.key} className="flex items-center gap-2">
                    <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                    <span className="text-slate-600 dark:text-muted-foreground">{item.label}</span>
                    <span className="font-bold text-heading tabular-nums">{item.value}</span>
                </li>
            ))}
        </ul>
    );
}
