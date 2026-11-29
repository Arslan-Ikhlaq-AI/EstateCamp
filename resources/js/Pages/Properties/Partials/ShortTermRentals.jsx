import DataTable from '@/Components/DataTable';
import { SectionCard } from '@/Components/DetailCards';
import { RentStandingBadge, StandingDetail, useRentalPlace } from '@/Components/FinanceBadges';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { Link } from '@inertiajs/react';
import { KeyRoundIcon } from 'lucide-react';
import SectionLink from './SectionLink';

/**
 * The running short-term rentals here: who takes which rooms since when,
 * the rent a month and where their rent stands, with the month's rent
 * and what is owed under the table.
 */
export default function ShortTermRentals({ property, rentals, currency }) {
    const { t, formatDate, formatMoney } = useTranslation();
    const can = useCan();
    const rentalPlace = useRentalPlace();
    const monthly = rentals.reduce((sum, rental) => sum + rental.monthlyRent, 0);
    const owed = rentals.reduce((sum, rental) => sum + rental.standing.arrears, 0);

    return (
        <SectionCard
            icon={KeyRoundIcon}
            iconTone="gold"
            title={t('propertyShow.rentals.title')}
            description={t('propertyShow.rentals.description')}
            action={can('rentals.view') && <SectionLink href={route('rentals.index', { properties: [property.code] })}>{t('propertyShow.rentals.all')}</SectionLink>}
            flush
        >
            <DataTable
                rows={rentals}
                columns={[
                    {
                        id: 'tenant',
                        header: t('propertyShow.rentals.columns.tenant'),
                        cell: (rental) => (
                            <div className="flex max-w-60 flex-col">
                                <Link href={route('rentals.show', rental.id)} dir="auto" className="truncate font-medium underline-offset-4 hover:text-brand-ink hover:underline">
                                    {rental.tenant?.name ?? rental.number}
                                </Link>
                                <span className="truncate text-xs text-muted-foreground">
                                    <span className="font-mono">{rental.number}</span>
                                    {rental.tenant?.phone && (
                                        <>
                                            {' · '}
                                            <span dir="ltr">{rental.tenant.phone}</span>
                                        </>
                                    )}
                                </span>
                            </div>
                        ),
                    },
                    {
                        id: 'rooms',
                        header: t('propertyShow.rentals.columns.rooms'),
                        cell: (rental) => (
                            <div className="flex flex-col text-sm whitespace-nowrap">
                                <span>{rentalPlace(rental)}</span>
                                <span className="text-xs text-muted-foreground">{t('propertyShow.rentals.since', { date: formatDate(rental.startDate) })}</span>
                            </div>
                        ),
                    },
                    {
                        id: 'rent',
                        header: t('finance.rentals.columns.rent'),
                        align: 'end',
                        cell: (rental) => <span className="font-medium whitespace-nowrap tabular-nums">{formatMoney(rental.monthlyRent, currency)}</span>,
                    },
                    {
                        id: 'standing',
                        header: t('finance.rentals.columns.standing'),
                        cell: (rental) => (
                            <div className="flex flex-col items-start gap-0.5">
                                <RentStandingBadge standing={rental.standing.standing} />
                                <StandingDetail standing={rental.standing} currency={currency} />
                            </div>
                        ),
                    },
                ]}
            />
            <p className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t px-4 py-3 text-sm sm:px-5 lg:px-6">
                <span className="text-muted-foreground">
                    {t('propertyShow.rentals.total', { count: rentals.length })}
                    {' · '}
                    <span className="font-semibold text-foreground tabular-nums">{t('propertyShow.rentals.perMonth', { amount: formatMoney(monthly, currency) })}</span>
                </span>
                {owed > 0 && <span className="font-semibold text-destructive tabular-nums">{t('propertyShow.rentals.owed', { amount: formatMoney(owed, currency) })}</span>}
            </p>
        </SectionCard>
    );
}
