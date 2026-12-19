import { ChartContainer, ChartTooltip } from '@/components/ui/chart';
import { useTranslation } from '@/hooks/use-translation';
import { DoorOpenIcon } from 'lucide-react';
import { useId, useMemo } from 'react';
import { Area, AreaChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from 'recharts';
import ChartCard from './ChartCard';
import { useChartFilters } from './chartFilters';
import { TooltipBox, useTimelineLabels } from './chartParts';

const OCCUPIED = 'var(--chart-1)';

/** More steps than this are a plain line, as their dots would touch. */
const MOST_DOTS = 31;

function OccupancyTooltip({ active, payload, long, total }) {
    const { t, formatNumber, formatPercent } = useTranslation();

    if (!active || !payload?.length) {
        return null;
    }

    const step = payload[0].payload;

    return (
        <TooltipBox
            title={long(step)}
            rows={[{ key: 'occupied', color: OCCUPIED, label: t('analyze.occupancy.occupied'), value: formatNumber(step.occupied) }]}
            footer={total > 0 ? [{ key: 'rate', label: t('analyze.occupancy.ofAll', { total: formatNumber(total) }), value: formatPercent((step.occupied / total) * 100) }] : []}
        />
    );
}

/**
 * Rooms, shops and apartments let at the end of each step, against a line
 * of how many there are, then how full each kind is on the last day.
 */
export default function OccupancyChart({ shared, currency, className }) {
    const { t, isRtl, formatCurrency, formatDate, formatNumber, formatPercent } = useTranslation();
    const { data: figures, property, filters, isLoading } = useChartFilters('occupancy', shared);
    const { by, steps, on, occupancy: places } = figures.charts;
    const occupancy = property === '' ? places.all : (places.properties[property] ?? places.none);
    const { short, long } = useTimelineLabels(by, steps);
    const gradientId = useId();
    const isAnimated = useMemo(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
    const data = steps.map((step, index) => ({ ...step, label: short(step), occupied: occupancy.steps[index] }));
    const rate = (value) => (value === null ? '—' : formatPercent(value));

    return (
        <ChartCard
            className={className}
            icon={DoorOpenIcon}
            tone="sky"
            filters={filters}
            isLoading={isLoading}
            title={t('analyze.occupancy.title')}
            description={t('analyze.occupancy.description')}
            figures={[
                { key: 'rate', label: t('analyze.occupancy.rate'), value: rate(occupancy.occupancyRate) },
                { key: 'empty', label: t('analyze.occupancy.empty'), value: formatNumber(occupancy.available) },
                ...(occupancy.lostRent > 0 ? [{ key: 'lost', label: t('analyze.occupancy.lost'), value: formatCurrency(occupancy.lostRent, currency) }] : []),
            ]}
            footer={
                <div className="flex flex-col gap-3">
                    <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
                        {occupancy.kinds
                            .filter((row) => row.total > 0)
                            .map((row) => (
                                <li key={row.kind} className="flex flex-col gap-1.5 text-[0.8125rem]">
                                    <span className="flex items-baseline justify-between gap-2">
                                        <span className="text-slate-600 dark:text-muted-foreground">{t(`analyze.occupancy.kinds.${row.kind}`)}</span>
                                        <span className="font-bold text-heading tabular-nums">{rate(row.occupancyRate)}</span>
                                    </span>
                                    <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-[color-mix(in_oklab,var(--chart-1)_18%,transparent)]">
                                        <span className="block h-full rounded-full" style={{ width: `${row.occupancyRate ?? 0}%`, backgroundColor: OCCUPIED }} />
                                    </span>
                                    <span className="text-xs text-slate-600 dark:text-muted-foreground">
                                        {t('analyze.occupancy.kindDetail', { occupied: formatNumber(row.occupied), total: formatNumber(row.total) })}
                                        {row.outOfService > 0 && ` · ${t('analyze.occupancy.outOfService', { count: formatNumber(row.outOfService) })}`}
                                    </span>
                                </li>
                            ))}
                    </ul>
                    <p className="text-xs text-muted-foreground">{t('analyze.occupancy.on', { date: formatDate(on) })}</p>
                </div>
            }
        >
            <ChartContainer config={{ occupied: { label: t('analyze.occupancy.occupied'), color: OCCUPIED } }} dir="ltr" className="aspect-auto h-64 w-full" initialDimension={{ width: 640, height: 256 }}>
                <AreaChart accessibilityLayer data={data} margin={{ top: 22, left: 4, right: 12, bottom: 0 }}>
                    <defs>
                        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={OCCUPIED} stopOpacity={0.32} />
                            <stop offset="95%" stopColor={OCCUPIED} stopOpacity={0.04} />
                        </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="label" reversed={isRtl} tickLine={false} axisLine={false} tickMargin={10} minTickGap={4} padding={{ left: 12, right: 12 }} />
                    <YAxis orientation={isRtl ? 'right' : 'left'} tickLine={false} axisLine={false} width={40} allowDecimals={false} domain={[0, Math.max(occupancy.total, 1)]} />
                    <ReferenceLine
                        y={occupancy.total}
                        stroke="var(--muted-foreground)"
                        strokeDasharray="4 4"
                        label={{ value: t('analyze.occupancy.all', { total: formatNumber(occupancy.total) }), position: isRtl ? 'insideBottomRight' : 'insideBottomLeft', fill: 'var(--muted-foreground)', fontSize: 11 }}
                    />
                    <ChartTooltip content={<OccupancyTooltip long={long} total={occupancy.total} />} />
                    <Area
                        type="monotone"
                        dataKey="occupied"
                        stroke={OCCUPIED}
                        strokeWidth={2.5}
                        fill={`url(#${gradientId})`}
                        dot={steps.length <= MOST_DOTS && { r: 4, fill: OCCUPIED, stroke: 'var(--card)', strokeWidth: 2, fillOpacity: 1 }}
                        activeDot={{ r: 5.5, stroke: 'var(--card)', strokeWidth: 2 }}
                        isAnimationActive={isAnimated}
                    />
                </AreaChart>
            </ChartContainer>
        </ChartCard>
    );
}
