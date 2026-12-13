import { PossessionBar, possessionPeriod } from '@/Components/RentFreeFields';
import { Badge } from '@/components/ui/badge';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { GiftIcon } from 'lucide-react';

/**
 * The landlord's free months on a lease, shown up front: how many and
 * whether before or after the contract, when no rent is paid, the paid
 * contract and when the property is handed back, with the bar of free and
 * paid time. `lease` has the contract dates, the hand-back date and
 * `rentFree` (see HeadLeaseController::rentFreeDetails()); `showNumber`
 * links to the lease, for pages that are not the lease's own.
 */
export default function RentFreeBanner({ lease, showNumber = false, className }) {
    const { t, formatDate } = useTranslation();
    const can = useCan();
    const { rentFree } = lease;
    const period = possessionPeriod(lease.startDate, lease.endDate, rentFree.months, rentFree.at);
    const isOver = rentFree.daysLeft < 0;

    return (
        <section
            aria-label={t('leasing.rentFree.title')}
            className={cn('flex flex-col gap-4 rounded-xl bg-success/[0.06] p-4 ring-1 ring-success/25 sm:p-5', className)}
        >
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                    <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success/15 text-success">
                        <GiftIcon className="size-5" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-xs font-semibold tracking-wide text-success uppercase">{t('leasing.rentFree.bannerKicker')}</span>
                        <h2 className="font-heading text-lg font-bold">
                            {t('leasing.rentFree.months', { count: rentFree.months })} · {t(`leasing.rentFree.at.${rentFree.at}`)}
                        </h2>
                        {showNumber && lease.number && (
                            <span className="text-xs text-muted-foreground">
                                {can('head_leases.view') ? (
                                    <Link href={route('head-leases.show', lease.id)} className="font-mono underline-offset-4 hover:text-brand-ink hover:underline">
                                        {lease.number}
                                    </Link>
                                ) : (
                                    <span className="font-mono">{lease.number}</span>
                                )}
                            </span>
                        )}
                    </div>
                </div>
                {rentFree.isNow ? (
                    <Badge variant="success">{t('leasing.rentFree.nowDaysLeft', { count: rentFree.daysLeft + 1 })}</Badge>
                ) : (
                    isOver && <Badge variant="secondary">{t('leasing.rentFree.over')}</Badge>
                )}
            </div>

            <dl className="grid gap-3 text-sm sm:grid-cols-3">
                <BannerFact label={t('leasing.rentFree.noRent')} className="text-success">
                    {formatDate(rentFree.from)} – {formatDate(rentFree.until)}
                </BannerFact>
                <BannerFact label={t('leasing.rentFree.paidPart')}>
                    {formatDate(lease.startDate)} – {formatDate(lease.endDate)}
                </BannerFact>
                <BannerFact label={t('leasing.rentFree.holdsUntil')}>{formatDate(lease.possessionEndDate)}</BannerFact>
            </dl>

            {period?.free && <PossessionBar period={period} contractFrom={lease.startDate} contractUntil={lease.endDate} months={rentFree.months} />}
        </section>
    );
}

function BannerFact({ label, className, children }) {
    return (
        <div className="flex min-w-0 flex-col gap-0.5 rounded-lg bg-background/70 px-3 py-2 ring-1 ring-foreground/[0.06]">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className={cn('font-semibold tabular-nums', className)}>{children}</dd>
        </div>
    );
}
