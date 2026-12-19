import DonutChart from '@/Components/DonutChart';
import { CASH_CATEGORIES } from '@/Components/FinanceBadges';
import { useTranslation } from '@/hooks/use-translation';
import { ArrowDownToLineIcon, ArrowUpFromLineIcon, ZapIcon } from 'lucide-react';
import ChartCard, { ChartRow } from './ChartCard';
import { useChartFilters } from './chartFilters';
import { SOURCE_COLORS, useCompactNumber, useSources } from './chartParts';

/**
 * What the company spends on its properties, in the colours and icons the
 * payments section gives the same money. The order keeps the violet of the
 * bills away from the grey of other payments, which sit too close on the
 * dark theme to touch round the donut.
 */
const SPENDING = {
    landlord: CASH_CATEGORIES.landlord_rent,
    bills: CASH_CATEGORIES.maintenance,
    contracts: CASH_CATEGORIES.maintenance_contract,
    utilities: { icon: ZapIcon, color: 'var(--cash-utilities)' },
    others: CASH_CATEGORIES.other_payment,
    extra_paid_out: CASH_CATEGORIES.extra_paid_out,
};

const SOURCE_ICONS = {
    contract_rent: CASH_CATEGORIES.client_payment.icon,
    short_term: CASH_CATEGORIES.rental_payment.icon,
    property_income: CASH_CATEGORIES.property_income.icon,
    extra_payments: CASH_CATEGORIES.extra_paid_out.icon,
};

/**
 * A donut with the total in its hole beside every kind, the largest first,
 * with its amount, its share and a bar of that share.
 */
function Breakdown({ title, totalLabel, segments, currency, empty }) {
    const { formatCurrency, formatMoney, formatPercent } = useTranslation();
    const compact = useCompactNumber();
    const total = segments.reduce((sum, segment) => sum + segment.value, 0);
    const ranked = segments.filter((segment) => segment.value > 0).sort((a, b) => b.value - a.value);

    return (
        <div className="@container">
            {total > 0 ? (
                <div className="flex flex-1 flex-col items-center gap-6 @lg:flex-row @lg:gap-8">
                    <DonutChart segments={segments} label={title} size={188} valueFormatter={(value) => formatMoney(value, currency)}>
                        <span className="text-xs text-slate-600 dark:text-muted-foreground">{totalLabel}</span>
                        <span className="font-display text-[1.5rem] leading-tight font-extrabold tracking-[-0.03em] text-heading">{compact.format(total)}</span>
                    </DonutChart>
                    <ul className="flex w-full min-w-0 flex-1 flex-col gap-3.5">
                        {ranked.map(({ key, label, value, color, icon: KindIcon }) => {
                            const share = (value / total) * 100;

                            return (
                                <li key={key} className="flex items-center gap-3">
                                    <span
                                        aria-hidden="true"
                                        className="flex size-8 shrink-0 items-center justify-center rounded-lg"
                                        style={{ color, backgroundColor: `color-mix(in oklab, ${color} 14%, transparent)` }}
                                    >
                                        <KindIcon className="size-4" />
                                    </span>
                                    <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                                        <span className="flex items-baseline gap-2 text-[0.8125rem]">
                                            <span className="min-w-0 flex-1 truncate font-medium text-slate-700 dark:text-slate-300">{label}</span>
                                            <span className="font-bold text-heading tabular-nums">{formatCurrency(value, currency)}</span>
                                            <span className="min-w-10 text-end text-xs text-slate-600 tabular-nums dark:text-muted-foreground">{formatPercent(share)}</span>
                                        </span>
                                        <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-slate-200/70 dark:bg-white/10">
                                            <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${share}%`, backgroundColor: color }} />
                                        </span>
                                    </span>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            ) : (
                <p className="flex flex-1 items-center justify-center py-12 text-center text-sm text-muted-foreground">{empty}</p>
            )}
        </div>
    );
}

/** The figures of the property chosen, or of all of them. */
const figuresOf = ({ properties, totals }, chosen) => properties.find((property) => String(property.id) === chosen) ?? totals;

function SourcesCard({ shared, currency }) {
    const kinds = useSources();
    const { t } = useTranslation();
    const { data, property, filters, isLoading } = useChartFilters('money', shared);
    const figures = figuresOf(data, property);

    return (
        <ChartCard icon={ArrowDownToLineIcon} tone="royal" title={t('analyze.sources.title')} description={t('analyze.sources.description')} filters={filters} isLoading={isLoading}>
            <Breakdown
                title={t('analyze.sources.title')}
                totalLabel={t('analyze.sources.total')}
                segments={kinds.map((kind) => ({ key: kind, label: t(`analyze.sources.${kind}`), value: figures.sources[kind], color: SOURCE_COLORS[kind], icon: SOURCE_ICONS[kind] }))}
                currency={currency}
                empty={t('analyze.stats.noTop')}
            />
        </ChartCard>
    );
}

/** What was paid, and under it how much of every hundred earned that was. */
function SpendingCard({ shared, currency }) {
    const { t, formatCurrency } = useTranslation();
    const { data, property, filters, isLoading } = useChartFilters('money', shared);
    const figures = figuresOf(data, property);
    const spent = figures.revenue > 0 ? Math.round((figures.expenses / figures.revenue) * 100) : null;
    const values = { hundred: formatCurrency(100, currency), spent: formatCurrency(spent ?? 0, currency), kept: formatCurrency(100 - (spent ?? 0), currency) };
    // Paid out of extra payments only for a company that counts them as revenue.
    const segments = Object.entries(SPENDING)
        .filter(([kind]) => figures.spending[kind] !== undefined)
        .map(([kind, { color, icon }]) => ({ key: kind, label: t(`analyze.spending.${kind}`), value: figures.spending[kind], color, icon }));

    return (
        <ChartCard
            icon={ArrowUpFromLineIcon}
            tone="amber"
            title={t('analyze.spending.title')}
            description={t('analyze.spending.description')}
            filters={filters}
            isLoading={isLoading}
            footer={spent !== null && figures.expenses > 0 && <p className="text-sm font-semibold text-heading">{t(spent > 100 ? 'analyze.flow.overspent' : 'analyze.flow.kept', values)}</p>}
        >
            <Breakdown title={t('analyze.spending.title')} totalLabel={t('analyze.spending.total')} segments={segments} currency={currency} empty={t('analyze.spending.none')} />
        </ChartCard>
    );
}

/** Where revenue comes from beside where the money goes. */
export default function MoneyFlow({ shared, currency }) {
    return (
        <ChartRow className="lg:grid-cols-2">
            <SourcesCard shared={shared} currency={currency} />
            <SpendingCard shared={shared} currency={currency} />
        </ChartRow>
    );
}
