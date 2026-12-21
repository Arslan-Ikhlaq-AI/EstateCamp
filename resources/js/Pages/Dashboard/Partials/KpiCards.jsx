import KpiCard from '@/Components/KpiCard';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { BanknoteIcon, HandCoinsIcon, HourglassIcon, PercentIcon } from 'lucide-react';

/**
 * The dashboard's headline figures, each linking to the page behind it:
 * occupancy of all rooms, shops and apartments and, for those who may see the properties (`rent`), this month's
 * rent of all of them: what is due, with the standard rent under it, what of
 * it was received and what is outstanding. The property list shows the same
 * for each property.
 */
export default function KpiCards({ summary, rent, currency }) {
    const { t, formatPercent, formatCurrency } = useTranslation();
    const can = useCan();
    const occupancy = summary.unitOccupancy;
    const money = (value) => formatCurrency(value, currency);
    const coveredShare = rent && rent.estimated > 0 ? (rent.received / rent.estimated) * 100 : null;

    return (
        <section aria-label={t('dashboard.title')} className={cn('grid grid-cols-2 gap-3 sm:gap-4', rent && 'xl:grid-cols-4')}>
            <KpiCard
                href={route(can('properties.view') ? 'properties.index' : 'rooms.index')}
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
                        value={money(rent.estimated)}
                        detail={t('dashboard.kpi.estimatedDetail', { amount: money(rent.standard) })}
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
