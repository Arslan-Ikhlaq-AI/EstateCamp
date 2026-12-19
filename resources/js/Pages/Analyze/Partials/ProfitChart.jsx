import { Card } from '@/components/ui/card';
import { ChartContainer, ChartTooltip } from '@/components/ui/chart';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { ScaleIcon, TrendingDownIcon, TrendingUpIcon } from 'lucide-react';
import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, ReferenceLine, XAxis, YAxis } from 'recharts';
import { FilterStrip, loadingClass, useChartFilters } from './chartFilters';
import { LOSS, PROFIT, TooltipBox, useCompactNumber, useTimelineLabels } from './chartParts';

const REVENUE = 'var(--source-contracts)';
const EXPENSES = 'var(--cash-out)';

/** A column standing on the zero line, or hanging from it when it is a loss. */
function ProfitColumn({ x, y, width, height, value }) {
    const size = Math.abs(height);

    if (!value || size <= 0 || width <= 0) {
        return null;
    }

    return <rect x={x} y={Math.min(y, y + height)} width={width} height={size} rx={Math.min(6, width / 2, size / 2)} fill={value < 0 ? LOSS : PROFIT} />;
}

function ProfitTooltip({ active, payload, long, currency }) {
    const { t, formatMoney } = useTranslation();

    if (!active || !payload?.length) {
        return null;
    }

    const step = payload[0].payload;

    return (
        <TooltipBox
            title={long(step)}
            rows={[
                { key: 'revenue', color: REVENUE, label: t('analyze.profit.revenue'), value: formatMoney(step.earned, currency) },
                { key: 'expenses', color: EXPENSES, label: t('analyze.profit.expenses'), value: formatMoney(step.spent, currency) },
            ]}
            footer={[{ key: 'net', color: step.net < 0 ? LOSS : PROFIT, label: t(step.net < 0 ? 'analyze.profit.loss' : 'analyze.profit.profit'), value: formatMoney(step.net, currency) }]}
        />
    );
}

/** One line of the sum beside the chart: earned, spent, and what that leaves. */
function SumRow({ label, value, color, share, isResult = false }) {
    return (
        <li className={cn('flex flex-col gap-1.5', isResult && 'border-t pt-3')}>
            <span className="flex items-baseline justify-between gap-3">
                <span className={cn('text-[0.8125rem] font-medium text-slate-700 dark:text-slate-300', isResult && 'font-bold text-heading dark:text-heading')}>{label}</span>
                <span className={cn('font-bold text-heading tabular-nums', isResult ? 'font-display text-[1.375rem] leading-none font-extrabold tracking-[-0.03em]' : 'text-sm')}>{value}</span>
            </span>
            <span aria-hidden="true" className="block h-2 overflow-hidden rounded-full bg-slate-200/70 dark:bg-white/10">
                <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${share}%`, backgroundColor: color }} />
            </span>
        </li>
    );
}

/**
 * What was left in each step of the timeline: a column up for a profit,
 * down for a loss. Beside it, revenue less expenses for the whole period.
 */
export default function ProfitChart({ shared, currency }) {
    const { data: money, property: chosen, filters, isLoading } = useChartFilters('money', shared);
    const { timeline, by, totals, properties } = money;
    const { t, isRtl, dir, formatCurrency, formatPercent } = useTranslation();
    const { short, long } = useTimelineLabels(by, timeline);
    const compact = useCompactNumber();
    const isAnimated = useMemo(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
    const figures = properties.find((property) => String(property.id) === chosen) ?? totals;
    const data = timeline.map((step, index) => {
        const [earned, spent] = [figures.timeline[index], figures.expenseTimeline[index]];

        return { from: step.from, to: step.to, label: short(step), earned, spent, net: Math.round((earned - spent) * 100) / 100 };
    });
    const moved = data.filter((step) => step.earned > 0 || step.spent > 0);
    const ranked = [...moved].sort((a, b) => b.net - a.net);
    const isLoss = figures.net < 0;
    const largest = Math.max(figures.revenue, figures.expenses, 1);
    const bucket = t(`analyze.buckets.${by}`);

    // Amounts by the columns only where the longest has room beside its neighbours.
    const tipWidth = Math.max(...data.map((step) => compact.format(step.net).length)) * 6.2;

    const renderTip = ({ x, y, width, height, value }) => {
        if (!value || width * 1.2 < tipWidth) {
            return null;
        }

        return (
            <text x={x + width / 2} y={value < 0 ? Math.max(y, y + height) + 14 : Math.min(y, y + height) - 7} textAnchor="middle" className="fill-foreground text-[0.6875rem] font-bold tabular-nums">
                {compact.format(value)}
            </text>
        );
    };

    return (
        <Card aria-busy={isLoading} className="min-w-0 gap-0 py-0">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b bg-linear-to-b from-emerald-50 to-card px-(--card-spacing) py-4 dark:from-emerald-400/10">
                <div className="flex min-w-0 flex-1 basis-60 gap-3">
                    <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-md shadow-emerald-600/30">
                        <ScaleIcon className="size-[1.125rem]" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                        <h2 className="font-display text-[1.0625rem] leading-tight font-extrabold tracking-[-0.02em] text-heading">
                            {t('analyze.profit.title')} <span className="font-sans text-[0.9375rem] font-normal tracking-normal text-slate-600 dark:text-muted-foreground">{t(`analyze.columns.by.${by}`)}</span>
                        </h2>
                        <p className="text-[0.8125rem] leading-snug text-pretty text-slate-600 dark:text-muted-foreground">{t('analyze.profit.description')}</p>
                    </div>
                </div>
                <SeriesKeys
                    items={[
                        { color: PROFIT, label: t('analyze.profit.profit') },
                        { color: LOSS, label: t('analyze.profit.loss') },
                    ]}
                />
            </div>

            <FilterStrip>{filters}</FilterStrip>

            <div className={cn('grid lg:grid-cols-[minmax(0,1fr)_19rem] 2xl:grid-cols-[minmax(0,1fr)_22rem]', loadingClass(isLoading))}>
                <div className="relative min-w-0 px-(--card-spacing) py-4">
                    <ChartContainer config={{ net: { label: t('analyze.profit.profit'), color: PROFIT } }} dir="ltr" className="aspect-auto h-72 w-full" initialDimension={{ width: 960, height: 288 }}>
                        <BarChart accessibilityLayer data={data} margin={{ top: 22, left: 4, right: 4, bottom: 4 }} barCategoryGap="18%" maxBarSize={by === 'month' ? 64 : 40}>
                            <CartesianGrid vertical={false} />
                            <XAxis dataKey="label" reversed={isRtl} tickLine={false} axisLine={false} tickMargin={10} minTickGap={8} />
                            <YAxis orientation={isRtl ? 'right' : 'left'} tickLine={false} axisLine={false} width={isRtl ? 64 : 52} padding={{ bottom: 18 }} tickFormatter={(value) => compact.format(value)} />
                            <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeOpacity={0.5} />
                            <ChartTooltip cursor={{ fill: 'var(--muted)', radius: 10 }} content={<ProfitTooltip long={long} currency={currency} />} />
                            <Bar dataKey="net" shape={<ProfitColumn />} isAnimationActive={isAnimated}>
                                <LabelList dataKey="net" content={renderTip} />
                            </Bar>
                        </BarChart>
                    </ChartContainer>
                    {moved.length === 0 && (
                        <p dir={dir} className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
                            {t('analyze.profit.empty')}
                        </p>
                    )}
                </div>

                <div className="flex flex-col justify-center gap-5 border-t px-(--card-spacing) py-5 lg:border-s lg:border-t-0">
                    <ul className="flex flex-col gap-3.5">
                        <SumRow label={t('analyze.profit.revenue')} value={formatCurrency(figures.revenue, currency)} color={REVENUE} share={(figures.revenue / largest) * 100} />
                        <SumRow label={t('analyze.profit.expenses')} value={`− ${formatCurrency(figures.expenses, currency)}`} color={EXPENSES} share={(figures.expenses / largest) * 100} />
                        <SumRow
                            isResult
                            label={t(isLoss ? 'analyze.profit.loss' : 'analyze.profit.profit')}
                            value={formatCurrency(figures.net, currency)}
                            color={isLoss ? LOSS : PROFIT}
                            share={(Math.abs(figures.net) / largest) * 100}
                        />
                    </ul>
                    {!isLoss && figures.revenue > 0 && (
                        <p className="text-[0.8125rem] text-slate-600 dark:text-muted-foreground">{t('analyze.stats.margin', { percent: formatPercent((figures.net / figures.revenue) * 100) })}</p>
                    )}
                    {ranked.length > 1 && (
                        <dl className="grid grid-cols-2 gap-4 border-t pt-4">
                            {[
                                { step: ranked[0], icon: TrendingUpIcon, color: PROFIT, label: t('analyze.columns.best', { bucket }) },
                                { step: ranked[ranked.length - 1], icon: TrendingDownIcon, color: LOSS, label: t('analyze.profit.weakest', { bucket }) },
                            ].map(({ step, icon: Icon, color, label }) => (
                                <div key={label} className="flex min-w-0 flex-col gap-0.5">
                                    <dt className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-muted-foreground">
                                        <Icon aria-hidden="true" className="size-3.5 shrink-0 rtl:-scale-x-100" style={{ color }} />
                                        <span className="truncate">{label}</span>
                                    </dt>
                                    <dd className="flex flex-col">
                                        <span className="font-display text-[0.9375rem] leading-tight font-extrabold tracking-[-0.02em] text-heading tabular-nums">{formatCurrency(step.net, currency)}</span>
                                        <span className="text-xs text-slate-600 dark:text-muted-foreground">{step.label}</span>
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    )}
                </div>
            </div>
        </Card>
    );
}

function SeriesKeys({ items }) {
    return (
        <ul className="flex gap-4 text-[0.8125rem] text-slate-600 dark:text-muted-foreground">
            {items.map((item) => (
                <li key={item.label} className="flex items-center gap-2">
                    <span aria-hidden="true" className="size-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                    {item.label}
                </li>
            ))}
        </ul>
    );
}
