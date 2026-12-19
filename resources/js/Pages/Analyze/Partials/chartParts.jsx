import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { usePage } from '@inertiajs/react';
import { useMemo } from 'react';

const parseDay = (day) => new Date(`${day}T00:00:00`);

export const SOURCES = ['contract_rent', 'short_term', 'property_income'];

/**
 * Where this company's revenue comes from: the extra payments too when it
 * counts them as revenue, as the page says in `moneyKinds`.
 */
export function useSources() {
    return usePage().props.moneyKinds?.revenue ?? SOURCES;
}

/**
 * Where revenue comes from, each source in a brand colour of its own: royal
 * for client contracts (the main money), cyan for short-term rentals, gold
 * for property income. Validated together in both themes.
 */
export const SOURCE_COLORS = {
    contract_rent: 'var(--source-contracts)',
    short_term: 'var(--source-short-term)',
    property_income: 'var(--source-property)',
    extra_payments: 'var(--source-extra)',
};

/** What was kept and what was lost, told apart by side of zero or a label too. */
export const PROFIT = 'var(--chart-profit)';
export const LOSS = 'var(--chart-loss)';

/**
 * The ink of a figure set inside each source's fill: white or navy,
 * whichever reads best on it.
 */
export const SOURCE_INKS = {
    contract_rent: 'fill-white',
    short_term: 'fill-[#070d33]',
    property_income: 'fill-[#070d33]',
    extra_payments: 'fill-white',
};

/**
 * One source's part of a column: a block with every corner rounded and a
 * gap of the surface above and below, so the parts of a stack read apart.
 * `radius` is the largest rounding; small parts get less.
 */
export function ColumnSegment({ x, y, width, height, fill, radius = 8, gap = 3 }) {
    if (!height || height <= 0 || width <= 0) {
        return null;
    }

    const inset = height > gap * 2 ? gap / 2 : 0;
    const h = Math.max(height - inset * 2, 1);
    const r = Math.min(radius, width / 2, h / 2);

    return <rect x={x} y={y + inset} width={width} height={h} rx={r} ry={r} fill={fill} />;
}

/**
 * Whether a step of the timeline covers a whole calendar month.
 */
function isWholeMonth(step) {
    const after = parseDay(step.to);
    after.setDate(after.getDate() + 1);

    return step.from.endsWith('-01') && after.getDate() === 1;
}

/**
 * Amounts shortened for an axis or a bar's tip (12K, 1.2M).
 */
export function useCompactNumber() {
    const { locale } = useTranslation();
    const intl = LOCALES[locale].intl;

    return useMemo(() => new Intl.NumberFormat(intl, { notation: 'compact', maximumFractionDigits: 1, numberingSystem: 'latn' }), [intl]);
}

/**
 * Words for the steps of the timeline, grouped by `by` (day, week or
 * month): a short label for an axis ("6 Oct", "Oct") and a full one for a
 * tooltip ("6 Oct 2026 – 12 Oct 2026", "October 2026"). Months carry the
 * year when the timeline crosses one.
 */
export function useTimelineLabels(by, timeline) {
    const { locale, formatDate } = useTranslation();
    const intl = LOCALES[locale].intl;
    const crossesYear = timeline.length > 0 && timeline[0].from.slice(0, 4) !== timeline[timeline.length - 1].from.slice(0, 4);

    return useMemo(() => {
        const dayMonth = new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'short', numberingSystem: 'latn' });
        const month = new Intl.DateTimeFormat(intl, { month: 'short', ...(crossesYear && { year: '2-digit' }), numberingSystem: 'latn' });
        const longMonth = new Intl.DateTimeFormat(intl, { month: 'long', year: 'numeric', numberingSystem: 'latn' });
        const range = (step) => (step.from === step.to ? formatDate(step.from) : `${formatDate(step.from)} – ${formatDate(step.to)}`);

        return {
            short: (step) => (by === 'month' ? month : dayMonth).format(parseDay(step.from)),
            long: (step) => (by === 'month' && isWholeMonth(step) ? longMonth.format(parseDay(step.from)) : range(step)),
        };
    }, [by, intl, crossesYear, formatDate]);
}

function TooltipRow({ row, isStrong = false }) {
    return (
        <div className="flex items-center gap-2 leading-none">
            {row.color ? <span aria-hidden="true" className="h-3 w-1 shrink-0 rounded-[2px]" style={{ backgroundColor: row.color }} /> : <span className="w-1" />}
            <span className="flex-1 text-muted-foreground">{row.label}</span>
            <span className={cn('ms-3 text-foreground tabular-nums', isStrong ? 'font-semibold' : 'font-medium')}>{row.value}</span>
        </div>
    );
}

/**
 * A tooltip in the look of the chart library's own: a title, then rows of
 * a short colour key, a name and a value, the value leading. `footer` rows,
 * such as a total, follow under a hairline, the first one in bold.
 */
export function TooltipBox({ title, rows, footer = [] }) {
    const { dir } = useTranslation();

    return (
        <div dir={dir} className="grid min-w-48 gap-1.5 rounded-lg bg-popover px-3 py-2 text-xs text-popover-foreground shadow-(--overlay-shadow) ring-1 ring-foreground/10">
            <div className="font-medium">{title}</div>
            <div className="grid gap-1.5">
                {rows.map((row) => (
                    <TooltipRow key={row.key} row={row} />
                ))}
            </div>
            {footer.length > 0 && (
                <div className="mt-0.5 grid gap-1.5 border-t pt-2">
                    {footer.map((row, index) => (
                        <TooltipRow key={row.key} row={row} isStrong={index === 0} />
                    ))}
                </div>
            )}
        </div>
    );
}

/**
 * The tooltip of a revenue column: what each source brought in that step,
 * then the total and, when there is one, the same step of the period
 * before. `long` names the step.
 */
export function SourcesTooltip({ active, payload, long, currency }) {
    const sources = useSources();
    const { t, formatMoney } = useTranslation();

    if (!active || !payload?.length) {
        return null;
    }

    const step = payload[0].payload;

    return (
        <TooltipBox
            title={long(step)}
            rows={sources.map((source) => ({ key: source, color: SOURCE_COLORS[source], label: t(`analyze.sources.${source}`), value: formatMoney(step[source], currency) }))}
            footer={[
                { key: 'total', label: t('analyze.columns.total'), value: formatMoney(step.total, currency) },
                ...(step.previous === null || step.previous === undefined ? [] : [{ key: 'previous', label: t('analyze.columns.previous'), value: formatMoney(step.previous, currency) }]),
            ]}
        />
    );
}
