import { CASH_CATEGORIES } from '@/Components/FinanceBadges';
import { useTranslation } from '@/hooks/use-translation';
import { BanknoteIcon, CalendarCheckIcon, FileTextIcon, HandCoinsIcon, UsersIcon, WrenchIcon } from 'lucide-react';
import ChartCard, { ChartRow, SeriesLegend } from './ChartCard';
import OccupancyChart from './OccupancyChart';
import StackedColumns from './StackedColumns';
import { useChartFilters } from './chartFilters';
import { LOSS, PROFIT, SOURCE_COLORS, useCompactNumber } from './chartParts';

const AGREEMENT_COLORS = {
    contract: SOURCE_COLORS.contract_rent,
    short_term: SOURCE_COLORS.short_term,
    head_lease: CASH_CATEGORIES.landlord_rent.color,
    maintenance: CASH_CATEGORIES.maintenance_contract.color,
};

const WAITING = 'var(--cash-out)';
const VIOLET = 'var(--cash-maintenance)';

/** How many roles the staff card names before adding up the rest. */
const ROLES_SHOWN = 7;

const sumOf = (steps, key) => steps.reduce((sum, step) => sum + (step[key] ?? 0), 0);

/**
 * One of the charts (`name`) with its own filters: the figures of the
 * property chosen, or of all of them, and the steps of time they are for.
 */
function usePortfolioChart(name, shared) {
    const { data, property, filters, isLoading } = useChartFilters(name, shared);
    const chart = data.charts[name];

    return {
        chart,
        figures: property === '' ? chart.all : (chart.properties[property] ?? chart.none),
        by: data.charts.by,
        steps: data.charts.steps,
        card: { filters, isLoading },
    };
}

/**
 * A card of columns split in parts (`series`), with the parts named under it
 * and what each adds up to, written by `format`.
 */
function StackCard({ by, steps, amounts, series, format, formatTotal = format, tip, totalLabel, empty, ...card }) {
    const shown = series.filter(({ key }) => sumOf(amounts, key) > 0);

    return (
        <ChartCard {...card} footer={shown.length > 0 && <SeriesLegend items={shown.map((item) => ({ ...item, value: formatTotal(sumOf(amounts, item.key)) }))} />}>
            <StackedColumns by={by} steps={steps} amounts={amounts} series={series} format={format} tip={tip} totalLabel={totalLabel} empty={empty} />
        </ChartCard>
    );
}

/** Agreements in force at the end of each step, by kind; the legend counts those of the last one. */
function AgreementsCard({ shared }) {
    const { t, formatNumber } = useTranslation();
    const { chart, figures, by, steps, card } = usePortfolioChart('agreements', shared);
    const now = figures.steps[figures.steps.length - 1];
    const series = chart.kinds.map((kind) => ({ key: kind, color: AGREEMENT_COLORS[kind], label: t(`analyze.agreements.kinds.${kind}`) }));

    return (
        <ChartCard
            {...card}
            icon={FileTextIcon}
            tone="royal"
            title={t('analyze.agreements.title')}
            description={t('analyze.agreements.description')}
            figures={[
                { key: 'running', label: t('analyze.agreements.running'), value: formatNumber(Object.values(now).reduce((sum, count) => sum + count, 0)) },
                { key: 'ending', label: t('analyze.agreements.ending'), value: formatNumber(figures.ending) },
            ]}
            footer={<SeriesLegend items={series.map((item) => ({ ...item, value: formatNumber(now[item.key]) }))} />}
        >
            <StackedColumns by={by} steps={steps} amounts={figures.steps} series={series} format={formatNumber} totalLabel={t('analyze.agreements.total')} empty={t('analyze.agreements.empty')} />
        </ChartCard>
    );
}

/** Rent by when it was due, and how much of it was paid. */
function RentCard({ shared, currency }) {
    const { t, formatCurrency, formatMoney, formatPercent } = useTranslation();
    const { figures, by, steps, card } = usePortfolioChart('rent', shared);
    const [paid, left] = [sumOf(figures.steps, 'paid'), sumOf(figures.steps, 'left')];

    return (
        <StackCard
            {...card}
            icon={HandCoinsIcon}
            tone="emerald"
            title={t('analyze.rent.title')}
            description={t('analyze.rent.description')}
            figures={[
                { key: 'paid', label: t('analyze.rent.paidShare'), value: paid + left > 0 ? formatPercent((paid / (paid + left)) * 100) : '—' },
                { key: 'late', label: t('analyze.rent.late'), value: formatCurrency(figures.late, currency), className: figures.late > 0 && 'text-destructive' },
            ]}
            by={by}
            steps={steps}
            amounts={figures.steps}
            series={[
                { key: 'paid', color: PROFIT, label: t('analyze.rent.paid') },
                { key: 'left', color: WAITING, label: t('analyze.rent.left') },
            ]}
            format={(value) => formatMoney(value, currency)}
            formatTotal={(value) => formatCurrency(value, currency)}
            totalLabel={t('analyze.rent.total')}
            empty={t('analyze.rent.empty')}
        />
    );
}

/** Problems by when they were reported, and how many are fixed. */
function RepairsCard({ shared }) {
    const { t, formatNumber } = useTranslation();
    const compact = useCompactNumber();
    const { figures, by, steps, card } = usePortfolioChart('repairs', shared);

    return (
        <StackCard
            {...card}
            icon={WrenchIcon}
            tone="amber"
            title={t('analyze.repairs.title')}
            description={t('analyze.repairs.description')}
            figures={[
                { key: 'total', label: t('analyze.repairs.total'), value: formatNumber(sumOf(figures.steps, 'finished') + sumOf(figures.steps, 'open')) },
                { key: 'open', label: t('analyze.repairs.open'), value: formatNumber(sumOf(figures.steps, 'open')) },
            ]}
            by={by}
            steps={steps}
            amounts={figures.steps}
            series={[
                { key: 'finished', color: VIOLET, label: t('analyze.repairs.finished') },
                { key: 'open', color: WAITING, label: t('analyze.repairs.open') },
            ]}
            format={formatNumber}
            tip={(step) => compact.format(step.total)}
            totalLabel={t('analyze.repairs.total')}
            empty={t('analyze.repairs.empty')}
        />
    );
}

/** Salaries by the month they are for, whatever the other charts are grouped in. */
function SalariesCard({ shared, currency }) {
    const { t, formatCurrency, formatMoney } = useTranslation();
    const { chart, figures, card } = usePortfolioChart('salaries', shared);

    return (
        <StackCard
            {...card}
            icon={BanknoteIcon}
            tone="violet"
            title={t('analyze.salaries.title')}
            description={t('analyze.salaries.description')}
            figures={[{ key: 'left', label: t('analyze.salaries.left'), value: formatCurrency(sumOf(figures.steps, 'left'), currency) }]}
            by="month"
            steps={chart.steps}
            amounts={figures.steps}
            series={[
                { key: 'paid', color: VIOLET, label: t('analyze.salaries.paid') },
                { key: 'left', color: WAITING, label: t('analyze.salaries.left') },
            ]}
            format={(value) => formatMoney(value, currency)}
            formatTotal={(value) => formatCurrency(value, currency)}
            totalLabel={t('analyze.salaries.total')}
            empty={t('analyze.salaries.empty')}
        />
    );
}

/** Days marked on the attendance sheet, and what part of them was worked. */
function AttendanceCard({ shared }) {
    const { t, formatNumber, formatPercent } = useTranslation();
    const { figures, by, steps, card } = usePortfolioChart('attendance', shared);
    const rate = ({ present = 0, half_day = 0, absent = 0 }) => {
        const days = present + half_day + absent;

        return days > 0 ? formatPercent(((present + half_day / 2) / days) * 100) : '—';
    };

    return (
        <StackCard
            {...card}
            icon={CalendarCheckIcon}
            tone="emerald"
            title={t('analyze.attendance.title')}
            description={t('analyze.attendance.description')}
            figures={[
                {
                    key: 'rate',
                    label: t('analyze.attendance.rate'),
                    value: rate({ present: sumOf(figures.steps, 'present'), half_day: sumOf(figures.steps, 'half_day'), absent: sumOf(figures.steps, 'absent') }),
                },
            ]}
            by={by}
            steps={steps}
            amounts={figures.steps}
            series={[
                { key: 'present', color: PROFIT, label: t('staff.attendance.statuses.present') },
                { key: 'half_day', color: WAITING, label: t('staff.attendance.statuses.half_day') },
                { key: 'leave', color: VIOLET, label: t('analyze.attendance.leave') },
                { key: 'absent', color: LOSS, label: t('staff.attendance.statuses.absent') },
            ]}
            format={formatNumber}
            tip={rate}
            totalLabel={t('analyze.attendance.total')}
            empty={t('analyze.attendance.empty')}
        />
    );
}

/** The people employed on the last day: the commonest roles as bars, the rest added up. */
function StaffCard({ shared }) {
    const { t, formatDate, formatNumber } = useTranslation();
    const { chart, figures: staff, card } = usePortfolioChart('staff', shared);
    const roles = staff.roles.slice(0, ROLES_SHOWN);
    const others = staff.roles.slice(ROLES_SHOWN);

    return (
        <ChartCard
            {...card}
            icon={UsersIcon}
            tone="royal"
            title={t('analyze.staff.title')}
            description={t('analyze.staff.description', { date: formatDate(chart.on) })}
            figures={[
                { key: 'total', label: t('analyze.staff.total'), value: formatNumber(staff.total) },
                { key: 'onLeave', label: t('analyze.staff.onLeave'), value: formatNumber(staff.onLeave) },
            ]}
            footer={
                others.length > 0 && (
                    <p className="text-[0.8125rem] text-slate-600 dark:text-muted-foreground">
                        {t('analyze.staff.others', { roles: formatNumber(others.length), people: formatNumber(sumOf(others, 'count')) })}
                    </p>
                )
            }
        >
            {roles.length > 0 ? (
                <ul className="flex h-64 flex-col justify-around gap-2">
                    {roles.map((role) => (
                        <li key={role.name} className="flex flex-col gap-1">
                            <span className="flex items-baseline justify-between gap-3 text-[0.8125rem]">
                                <span dir="auto" className="min-w-0 truncate text-slate-700 dark:text-slate-300">
                                    {role.name || t('analyze.staff.noRole')}
                                </span>
                                <span className="font-bold text-heading tabular-nums">{formatNumber(role.count)}</span>
                            </span>
                            <span aria-hidden="true" className="block h-2 overflow-hidden rounded-full bg-slate-200/70 dark:bg-white/10">
                                <span className="block h-full rounded-full bg-(--source-contracts)" style={{ width: `${(role.count / roles[0].count) * 100}%` }} />
                            </span>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="flex h-64 items-center justify-center text-center text-sm text-muted-foreground">{t('analyze.staff.empty')}</p>
            )}
        </ChartCard>
    );
}

function Section({ title, description, children }) {
    return (
        <section aria-label={title} className="flex flex-col gap-5 lg:gap-6">
            <div className="flex flex-col gap-0.5 pt-2">
                <h2 className="font-display text-[1.25rem] leading-tight font-extrabold tracking-[-0.03em] text-heading">{title}</h2>
                <p className="text-[0.8125rem] text-slate-600 dark:text-muted-foreground">{description}</p>
            </div>
            {children}
        </section>
    );
}

/**
 * How the portfolio runs besides its money: occupancy, contracts, rent
 * charged, repairs, and the staff with their salaries and attendance.
 * Charts of pages the user may not open are left out.
 */
export default function PortfolioCharts({ shared, currency }) {
    const { t } = useTranslation();
    const { occupancy, agreements, rent, repairs, salaries, attendance, staff } = shared.charts;
    const staffCards = [salaries, attendance, staff].filter(Boolean).length;

    return (
        <>
            {(occupancy || agreements || rent || repairs) && (
                <Section title={t('analyze.sections.units')} description={t('analyze.sections.unitsDescription')}>
                    {(occupancy || agreements) && (
                        <ChartRow className={occupancy && agreements && 'lg:grid-cols-2'}>
                            {occupancy && <OccupancyChart shared={shared} currency={currency} />}
                            {agreements && <AgreementsCard shared={shared} />}
                        </ChartRow>
                    )}
                    {(rent || repairs) && (
                        <ChartRow className={rent && repairs && 'lg:grid-cols-2'}>
                            {rent && <RentCard shared={shared} currency={currency} />}
                            {repairs && <RepairsCard shared={shared} />}
                        </ChartRow>
                    )}
                </Section>
            )}

            {staffCards > 0 && (
                <Section title={t('analyze.sections.staff')} description={t('analyze.sections.staffDescription')}>
                    <ChartRow className={staffCards === 3 ? 'lg:grid-cols-2 xl:grid-cols-3' : staffCards === 2 && 'lg:grid-cols-2'}>
                        {salaries && <SalariesCard shared={shared} currency={currency} />}
                        {attendance && <AttendanceCard shared={shared} />}
                        {staff && <StaffCard shared={shared} />}
                    </ChartRow>
                </Section>
            )}
        </>
    );
}
