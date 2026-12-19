import { ChartContainer, ChartTooltip } from '@/components/ui/chart';
import { useTranslation } from '@/hooks/use-translation';
import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from 'recharts';
import { ColumnSegment, TooltipBox, useCompactNumber, useTimelineLabels } from './chartParts';

function StackTooltip({ active, payload, series, long, format, totalLabel }) {
    const { t } = useTranslation();

    if (!active || !payload?.length) {
        return null;
    }

    const step = payload[0].payload;

    return (
        <TooltipBox
            title={long(step)}
            rows={series.filter(({ key }) => step[key] > 0).map(({ key, color, label }) => ({ key, color, label, value: format(step[key]) }))}
            footer={[{ key: 'total', label: totalLabel ?? t('analyze.standard.total'), value: format(step.total) }]}
        />
    );
}

/**
 * A column for each step of the time charted (days, weeks or months, as `by`
 * says), stacked by `series` (`{ key, color, label }`), whose amounts are in
 * `amounts`, step by step. `format` writes an amount
 * in the tooltip and `tip` what stands over a column, its total by default;
 * tips show only where they have room beside their neighbours.
 */
export default function StackedColumns({ by = 'month', steps, amounts, series, format, tip, totalLabel, empty, height = 256 }) {
    const { dir, isRtl } = useTranslation();
    const { short, long } = useTimelineLabels(by, steps);
    const compact = useCompactNumber();
    const isAnimated = useMemo(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
    const data = steps.map((step, index) => ({
        ...step,
        label: short(step),
        ...amounts[index],
        total: series.reduce((sum, { key }) => sum + (amounts[index][key] ?? 0), 0),
    }));
    const shown = series.filter(({ key }) => data.some((step) => step[key] > 0));
    const config = Object.fromEntries(shown.map(({ key, color, label }) => [key, { label, color }]));
    const tipOf = (step) => (tip ? tip(step) : compact.format(step.total));
    const tipWidth = Math.max(...data.map((step) => tipOf(step).length)) * 6.2;

    const renderTip = ({ x, y, width, index }) =>
        data[index]?.total > 0 && width * 1.19 >= tipWidth ? (
            <text x={x + width / 2} y={y - 7} textAnchor="middle" className="fill-foreground text-[0.6875rem] font-bold tabular-nums">
                {tipOf(data[index])}
            </text>
        ) : null;

    return (
        <div className="relative">
            <ChartContainer config={config} dir="ltr" className="aspect-auto w-full" style={{ height }} initialDimension={{ width: 640, height }}>
                <BarChart accessibilityLayer data={data} margin={{ top: 22, left: 4, right: 4, bottom: 0 }} barCategoryGap="16%" maxBarSize={52}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="label" reversed={isRtl} tickLine={false} axisLine={false} tickMargin={10} minTickGap={4} />
                    <YAxis
                        orientation={isRtl ? 'right' : 'left'}
                        tickLine={false}
                        axisLine={false}
                        width={isRtl ? 64 : 48}
                        allowDecimals={false}
                        tickFormatter={(value) => compact.format(value)}
                    />
                    <ChartTooltip cursor={{ fill: 'var(--muted)', radius: 10 }} content={<StackTooltip series={shown} long={long} format={format} totalLabel={totalLabel} />} />
                    {shown.map(({ key }, index) => (
                        <Bar key={key} dataKey={key} stackId="step" fill={`var(--color-${key})`} shape={<ColumnSegment radius={6} />} isAnimationActive={isAnimated}>
                            {index === shown.length - 1 && <LabelList dataKey="total" content={renderTip} />}
                        </Bar>
                    ))}
                </BarChart>
            </ChartContainer>
            {shown.length === 0 && (
                <p dir={dir} className="pointer-events-none absolute inset-0 flex items-center justify-center text-center text-sm text-muted-foreground">
                    {empty}
                </p>
            )}
        </div>
    );
}
