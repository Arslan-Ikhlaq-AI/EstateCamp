import KpiCard from '@/Components/KpiCard';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { BanknoteIcon, HandCoinsIcon, HourglassIcon, PercentIcon } from 'lucide-react';

/**
 * The dashboard's headline figures, each linking to the page behind it:
 * occupancy and, for those who may see the properties (`rent`), this month's
 * rent of all of them: estimated, received and outstanding. The property
 * list shows the same three for each property.
 */
export default function KpiCards({ summary, rent, currency }) {
    const { t, formatPercent, formatCurrency } = useTranslation();
    const occupancy = summary.roomOccupancy;
    const money = (value) => formatCurrency(value, currency);
    // Not received ÷ expected: a cheque for several months can bring in more than the month's rent.
    const coveredShare = rent && rent.expected > 0 ? ((rent.expected - rent.pending) / rent.expected) * 100 : null;

    return (
        <section aria-label={t('dashboard.title')} className={cn('grid grid-cols-2 gap-3 sm:gap-4', rent && 'xl:grid-cols-4')}>
            <KpiCard
                href={route('rooms.index')}
                icon={PercentIcon}
                tone="royal"
                label={t('dashboard.kpi.occupancy')}
                value={occupancy.occupancyRate === null ? '—' : formatPercent(occupancy.occupancyRate)}
                meter={occupancy.occupancyRate ?? 0}
                detail={t('dashboard.kpi.occupancyDetail', { occupied: occupancy.occupied, total: occupancy.occupied + occupancy.available })}
            />
            {rent && (
                <>
                    <KpiCard
                        href={route('properties.index')}
                        icon={BanknoteIcon}
                        tone="violet"
                        label={t('dashboard.kpi.estimated')}
                        value={money(rent.expected)}
                        detail={t('dashboard.kpi.estimatedDetail', { count: summary.properties })}
                    />
                    <KpiCard
                        href={route('properties.index')}
                        icon={HandCoinsIcon}
                        tone="emerald"
                        label={t('dashboard.kpi.received')}
                        value={money(rent.received)}
                        meter={coveredShare ?? undefined}
                        detail={coveredShare === null ? t('dashboard.kpi.thisMonth') : t('dashboard.kpi.receivedDetail', { percent: formatPercent(coveredShare) })}
                    />
                    <KpiCard
                        href={route('properties.index')}
                        icon={HourglassIcon}
                        tone={rent.pending > 0 ? 'amber' : 'emerald'}
                        label={t('dashboard.kpi.outstanding')}
                        value={money(rent.pending)}
                        meter={coveredShare === null ? undefined : 100 - coveredShare}
                        detail={rent.pending > 0 ? t('dashboard.kpi.outstandingDetail', { count: rent.propertiesPending }) : t('dashboard.kpi.nothingOutstanding')}
                    />
                </>
            )}
        </section>
    );
}
