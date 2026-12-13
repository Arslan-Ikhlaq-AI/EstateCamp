import { SectionCard } from '@/Components/DetailCards';
import { ToneBadge } from '@/Components/LeasingBadges';
import { Button } from '@/components/ui/button';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { CircleCheckIcon, ClockIcon, GaugeIcon, PlusIcon } from 'lucide-react';
import { METER_KINDS } from './UtilityMetersPanel';

/**
 * The property's electricity and water meters as tiles: the kind, the
 * meter number in large type, its account, provider and where it is, and
 * for those who may see the bills whether this month's bill is paid.
 * Without meters it says so, with a way to add them.
 */
export default function PropertyMeters({ property, meters, currency, className }) {
    const { t, formatCurrency, formatDate } = useTranslation();
    const can = useCan();
    const editHref = `${route('properties.edit', property.id)}#step-meters`;
    const counts = ['electricity', 'water'].map((kind) => ({ kind, count: meters.list.filter((meter) => meter.kind === kind).length })).filter((entry) => entry.count > 0);

    return (
        <SectionCard
            icon={GaugeIcon}
            iconTone="gold"
            className={className}
            title={t('propertyShow.meters.title')}
            description={
                counts.length > 0
                    ? counts.map(({ kind, count }) => t(`propertyShow.meters.count.${kind}`, { count })).join(' · ')
                    : t('propertyShow.meters.description')
            }
            action={
                <div className="flex flex-wrap gap-2">
                    {meters.showsBills && meters.list.length > 0 && (
                        <Button variant="outline" size="sm" nativeButton={false} render={<Link href={route('utility-bills.index')} />}>
                            {t('propertyShow.meters.bills')}
                        </Button>
                    )}
                    {can('properties.edit') && meters.list.length > 0 && (
                        <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={editHref} />}>
                            {t('propertyShow.meters.edit')}
                        </Button>
                    )}
                </div>
            }
        >
            {meters.list.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed p-4">
                    <p className="text-sm text-muted-foreground">{t('propertyShow.meters.empty')}</p>
                    {can('properties.edit') && (
                        <Button size="sm" nativeButton={false} render={<Link href={editHref} />}>
                            <PlusIcon data-icon="inline-start" />
                            {t('propertyShow.meters.add')}
                        </Button>
                    )}
                </div>
            ) : (
                <ul className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                    {meters.list.map((meter) => {
                        const kind = METER_KINDS[meter.kind];
                        const details = [
                            meter.account_number && t('propertyShow.meters.account', { number: meter.account_number }),
                            meter.provider,
                            meter.location,
                        ].filter(Boolean);

                        return (
                            <li key={meter.id} className="flex min-w-0 items-start gap-3 rounded-xl bg-muted/40 p-4 ring-1 ring-foreground/[0.06]">
                                <span aria-hidden="true" className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl', kind.tile)}>
                                    <kind.icon className="size-5" />
                                </span>
                                <div className="flex min-w-0 flex-1 flex-col gap-1">
                                    <span className="text-xs font-semibold text-muted-foreground">{t(`propertyMeters.kinds.${meter.kind}`)}</span>
                                    <span dir="ltr" className="truncate text-start font-mono text-lg font-bold tracking-tight">
                                        {meter.meter_number}
                                    </span>
                                    {details.length > 0 && (
                                        <span dir="auto" className="text-xs break-words text-muted-foreground">
                                            {details.join(' · ')}
                                        </span>
                                    )}
                                    {meters.showsBills && (
                                        <span className="pt-1">
                                            {meter.bill ? (
                                                <ToneBadge tone="success" icon={CircleCheckIcon}>
                                                    {t('propertyShow.meters.paid', { amount: formatCurrency(meter.bill.amount, currency), date: formatDate(meter.bill.date) })}
                                                </ToneBadge>
                                            ) : (
                                                <ToneBadge tone="warning" icon={ClockIcon}>
                                                    {t('propertyShow.meters.toPay')}
                                                </ToneBadge>
                                            )}
                                        </span>
                                    )}
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </SectionCard>
    );
}
