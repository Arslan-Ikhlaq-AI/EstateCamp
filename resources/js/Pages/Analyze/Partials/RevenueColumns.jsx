import ChangeBadge from '@/Components/ChangeBadge';
import { usePeriodLabel } from '@/Components/PeriodFilter';
import { Card } from '@/components/ui/card';
import { ChartContainer, ChartTooltip } from '@/components/ui/chart';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { ActivityIcon, ChartColumnStackedIcon, HistoryIcon, TrophyIcon } from 'lucide-react';
import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from 'recharts';
import { loadingClass, useChartFilters } from './chartFilters';
import { ColumnSegment, SOURCE_COLORS, SOURCE_INKS, SourcesTooltip, useCompactNumber, useSources, useTimelineLabels } from './chartParts';

/**
 * A small figure in the card's header: what it is over the amount. Small
 * desktops leave out the icon and any `isExtra` figure, so the header stays one line.
 */
function Figure({ icon: Icon, className, label, value, isExtra = false }) {
    return (
        <div className={cn('flex items-center gap-2.5', isExtra && 'lg:max-2xl:hidden')}>
            <span aria-hidden="true" className={cn('flex size-8 shrink-0 lg:max-2xl:hidden items-center justify-center rounded-lg', className)}>
                <Icon className="size-4" />
            </span>
            <div className="flex flex-col">
                <dt className="text-xs text-slate-600 dark:text-muted-foreground">{label}</dt>
                <dd className="font-display text-[0.9375rem] leading-tight font-extrabold tracking-[-0.02em] text-heading tabular-nums">{value}</dd>
            </div>
        </div>
    );
}

/**
 * The figures beside the chart: the total with its change, then each source
 * with its amount and share, which is the chart's legend.
 */
function Summary({ figures, sources, previousLabel, currency }) {
    const { t, formatCurrency, formatPercent } = useTranslation();

    return (
        <div className="flex flex-col justify-center gap-4 border-b bg-linear-to-b from-blue-50/80 to-card px-(--card-spacing) py-4 lg:order-last lg:border-s lg:border-b-0 dark:from-brand-cyan/[0.07]">
            <div className="flex flex-col gap-0.5">
                <span className="text-xs font-semibold text-slate-600 dark:text-muted-foreground">{t('analyze.columns.total')}</span>
                <span className="font-display text-[1.625rem] leading-tight font-extrabold tracking-[-0.035em] text-heading tabular-nums">{formatCurrency(figures.revenue, currency)}</span>
                <ChangeBadge current={figures.revenue} previous={figures.previous?.revenue} previousLabel={previousLabel} />
            </div>

            <ul className="flex flex-col gap-2.5">
                {sources.map((source) => {
                    const value = figures.sources[source];
                    const share = figures.revenue > 0 ? (value / figures.revenue) * 100 : 0;

                    return (
                        <li key={source} className="flex flex-col gap-1.5">
                            <span className="flex items-baseline gap-2 text-[0.8125rem]">
                                <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: SOURCE_COLORS[source] }} />
                                <span className="min-w-0 flex-1 truncate font-medium text-slate-700 dark:text-slate-300">{t(`analyze.sources.${source}`)}</span>
                                <span className="font-bold text-heading tabular-nums">{formatCurrency(value, currency)}</span>
                                <span className="min-w-9 text-end text-xs text-slate-600 tabular-nums dark:text-muted-foreground">{formatPercent(share)}</span>
                            </span>
                            <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-slate-200/70 dark:bg-white/10">
                                <span
                                    className="block h-full rounded-full transition-[width] duration-500"
                                    style={{ width: `${Math.min(Math.max(share, 0), 100)}%`, backgroundColor: SOURCE_COLORS[source] }}
                                />
                            </span>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

/**
 * Revenue along the timeline as stacked columns, one part for each source
 * (client contracts, short-term rentals, extra income), for every property
 * together or the one chosen. Each column
 * carries its total, the best one in gold, and parts big enough their own
 * amount when the column has more than one. The figures sit beside the
 * chart, and its height follows the screen's, so on a desktop the whole card
 * shows under the headline figures without scrolling.
 */
export default function RevenueColumns({ shared, currency }) {
    const { data: money, property: chosen, filters, isLoading } = useChartFilters('money', shared);
    const { timeline, by, totals, properties, previousPeriod } = money;
    const { range } = usePeriodLabel();
    const previousLabel = previousPeriod ? range(previousPeriod) : null;
    const sources = useSources();
    const { t, dir, isRtl, formatCurrency } = useTranslation();
    const { short, long } = useTimelineLabels(by, timeline);
    const compact = useCompactNumber();
    const isAnimated = useMemo(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
    const figures = properties.find((property) => String(property.id) === chosen) ?? totals;
    const data = timeline.map((step, index) => ({
        ...step,
        label: short(step),
        ...figures.sourceTimeline[index],
        total: figures.timeline[index],
        previous: figures.previousTimeline?.[index] ?? null,
    }));
    const best = data.reduce((top, step, index) => (step.total > 0 && (top === null || step.total > data[top].total) ? index : top), null);
    const average = data.length > 0 ? figures.revenue / data.length : 0;
    const bucket = t(`analyze.buckets.${by}`);
    const config = Object.fromEntries(sources.map((source) => [source, { label: t(`analyze.sources.${source}`), color: SOURCE_COLORS[source] }]));

    const renderPart = (source) =>
        function PartLabel({ x, y, width, height, value, index }) {
            if (!(value > 0) || value === data[index]?.total || height < 22 || width < 34) {
                return null;
            }

            return (
                <text x={x + width / 2} y={y + height / 2} dy={4} textAnchor="middle" className={cn('text-[0.6875rem] font-semibold tabular-nums', SOURCE_INKS[source])}>
                    {compact.format(value)}
                </text>
            );
        };

    const renderTotal = ({ x, y, width, index }) => {
        const step = data[index];

        if (!step || step.total <= 0 || width < 22) {
            return null;
        }

        return (
            <text x={x + width / 2} y={y - 8} textAnchor="middle" className={cn('text-xs font-bold tabular-nums', index === best ? 'fill-gold-ink' : 'fill-foreground')}>
                {compact.format(step.total)}
            </text>
        );
    };

    return (
        <Card aria-busy={isLoading} className="min-w-0 gap-0 py-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-(--card-spacing) py-3">
                <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-royal text-white shadow-md shadow-brand-royal/30 dark:bg-brand-cyan dark:text-brand-navy">
                    <ChartColumnStackedIcon className="size-[1.125rem]" />
                </span>
                <h2 className="flex flex-wrap items-baseline gap-x-1.5 text-[0.9375rem] text-slate-600 dark:text-muted-foreground">
                    <span className="font-display text-[1.0625rem] font-extrabold tracking-[-0.02em] text-heading">{t('analyze.columns.title')}</span>
                    <span>{t(`analyze.columns.by.${by}`)}</span>
                </h2>
                {filters}
                <dl className="flex flex-wrap items-center gap-x-6 gap-y-2 lg:ms-auto">
                    {figures.previous && (
                        <Figure
                            isExtra
                            icon={HistoryIcon}
                            className="bg-violet-100 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300"
                            label={t('analyze.columns.previous')}
                            value={formatCurrency(figures.previous.revenue, currency)}
                        />
                    )}
                    <Figure
                        icon={ActivityIcon}
                        className="bg-blue-100 text-brand-royal dark:bg-brand-cyan/15 dark:text-brand-cyan"
                        label={t('analyze.columns.average', { bucket })}
                        value={formatCurrency(average, currency)}
                    />
                    {best !== null && (
                        <Figure
                            icon={TrophyIcon}
                            className="bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300"
                            label={`${t('analyze.columns.best', { bucket })} · ${data[best].label}`}
                            value={formatCurrency(data[best].total, currency)}
                        />
                    )}
                </dl>
            </div>

            <div className={cn('grid lg:grid-cols-[minmax(0,1fr)_19rem] 2xl:grid-cols-[minmax(0,1fr)_22rem]', loadingClass(isLoading))}>
                <Summary
                    figures={figures}
                    sources={sources}
                    previousLabel={previousLabel}
                    currency={currency}
                />

                <div className="relative min-w-0 px-(--card-spacing) py-4 lg:min-h-[clamp(15rem,calc(100svh-28rem),22rem)]">
                    <ChartContainer config={config} dir="ltr" className="aspect-auto h-64 w-full lg:absolute lg:inset-x-(--card-spacing) lg:inset-y-4 lg:h-auto lg:w-auto" initialDimension={{ width: 960, height: 320 }}>
                        <BarChart accessibilityLayer data={data} margin={{ top: 24, left: 4, right: 4, bottom: 0 }} barCategoryGap="18%" maxBarSize={by === 'month' ? 76 : 44}>
                            <CartesianGrid vertical={false} />
                            <XAxis dataKey="label" reversed={isRtl} tickLine={false} axisLine={false} tickMargin={10} minTickGap={8} />
                            <YAxis
                                orientation={isRtl ? 'right' : 'left'}
                                tickLine={false}
                                axisLine={false}
                                width={52}
                                allowDecimals={false}
                                tickFormatter={(value) => compact.format(value)}
                            />
                            <ChartTooltip cursor={{ fill: 'var(--muted)', radius: 10 }} content={<SourcesTooltip long={long} currency={currency} />} />
                            {sources.map((source, index) => (
                                <Bar key={source} dataKey={source} stackId="revenue" fill={`var(--color-${source})`} shape={<ColumnSegment />} isAnimationActive={isAnimated}>
                                    <LabelList dataKey={source} content={renderPart(source)} />
                                    {index === sources.length - 1 && <LabelList dataKey="total" content={renderTotal} />}
                                </Bar>
                            ))}
                        </BarChart>
                    </ChartContainer>
                    {figures.revenue === 0 && (
                        <p dir={dir} className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
                            {t('analyze.columns.empty')}
                        </p>
                    )}
                </div>
            </div>
        </Card>
    );
}
