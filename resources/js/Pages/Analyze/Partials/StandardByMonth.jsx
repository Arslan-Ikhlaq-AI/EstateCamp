import { CASH_CATEGORIES } from '@/Components/FinanceBadges';
import { useTranslation } from '@/hooks/use-translation';
import { CalendarArrowDownIcon, CalendarArrowUpIcon } from 'lucide-react';
import ChartCard, { ChartRow, SeriesLegend } from './ChartCard';
import StackedColumns from './StackedColumns';
import { useChartFilters } from './chartFilters';
import { SOURCE_COLORS } from './chartParts';

/** What is paid out, in the colours the payments section gives the same money. */
const EXPENSE_COLORS = {
    landlord: CASH_CATEGORIES.landlord_rent.color,
    salaries: CASH_CATEGORIES.salary.color,
    maintenance: CASH_CATEGORIES.maintenance.color,
    bills: CASH_CATEGORIES.bill.color,
    others: CASH_CATEGORIES.other_payment.color,
    contracts: CASH_CATEGORIES.maintenance_contract.color,
    extra_paid_out: CASH_CATEGORIES.extra_paid_out.color,
};

/** Each side's icon and tone, its colours and where its kinds are named. */
const SIDES = {
    revenue: { icon: CalendarArrowDownIcon, tone: 'emerald', colors: SOURCE_COLORS, names: 'analyze.sources' },
    expense: { icon: CalendarArrowUpIcon, tone: 'amber', colors: EXPENSE_COLORS, names: 'analyze.standard.kinds' },
};

/**
 * One side, revenue or expenses, as a stacked column for each month, its
 * kinds named under the chart with what each comes to.
 */
function StandardCard({ side, shared, currency }) {
    const { t, formatCurrency, formatMoney } = useTranslation();
    const { data, property, filters, isLoading } = useChartFilters('standard', shared);
    const { months, kinds: allKinds, totals, properties, hasComingMonths } = data.standard;
    const { icon, tone, colors, names } = SIDES[side];
    const kinds = allKinds[side];
    const amounts = property === '' ? totals[side] : (properties[property]?.[side] ?? months.map(() => ({})));
    const sums = Object.fromEntries(kinds.map((kind) => [kind, amounts.reduce((sum, month) => sum + (month[kind] ?? 0), 0)]));
    const total = Object.values(sums).reduce((sum, amount) => sum + amount, 0);
    const series = kinds.map((kind) => ({ key: kind, color: colors[kind], label: t(`${names}.${kind}`) }));
    const shown = series.filter(({ key }) => sums[key] > 0);

    return (
        <ChartCard
            icon={icon}
            tone={tone}
            filters={filters}
            isLoading={isLoading}
            title={t(`analyze.standard.${side}.title`)}
            description={t(`analyze.standard.${side}.description`)}
            figures={[
                { key: 'average', label: t('analyze.standard.average'), value: formatCurrency(total / months.length, currency) },
                { key: 'total', label: t('analyze.standard.total'), value: formatCurrency(total, currency) },
            ]}
            footer={
                shown.length > 0 && (
                    <div className="flex flex-col gap-2.5">
                        <SeriesLegend items={shown.map((item) => ({ ...item, value: formatCurrency(sums[item.key], currency) }))} />
                        {hasComingMonths && <p className="text-xs text-muted-foreground">{t('analyze.standard.comingMonths')}</p>}
                    </div>
                )
            }
        >
            <StackedColumns steps={months} amounts={amounts} series={series} format={(value) => formatMoney(value, currency)} empty={t(`analyze.standard.${side}.empty`)} />
        </ChartCard>
    );
}

/**
 * Standard revenue beside standard expenses, month by month, each on its own
 * scale so one costly month does not flatten the other chart:
 * contracts with clients and landlords divided evenly over their months
 * however they are paid, and one-off costs in the month they were paid.
 */
export default function StandardByMonth({ shared, currency }) {
    const { t } = useTranslation();

    return (
        <section aria-label={t('analyze.standard.label')}>
            <ChartRow className="lg:grid-cols-2">
                {['revenue', 'expense'].map((side) => (
                    <StandardCard key={side} side={side} shared={shared} currency={currency} />
                ))}
            </ChartRow>
        </section>
    );
}
