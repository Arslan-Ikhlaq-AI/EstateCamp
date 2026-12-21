import { ListSearch } from '@/Components/ListToolbar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { Link } from '@inertiajs/react';
import { KeyRoundIcon, PlusIcon } from 'lucide-react';
import ShortTermRentals from './ShortTermRentals';

const STATUS_FILTERS = ['all', 'active', 'ended'];

/**
 * What a search finds a rental by: its number, its tenant and the rooms it takes.
 */
const rentalWords = (rental) => [rental.number, rental.tenant?.name, rental.tenant?.phone, ...[...rental.rooms, ...rental.apartments, ...rental.shops].map((unit) => unit.number)];

/**
 * The property's short-term contracts, filtered by `status` and searched by
 * tenant, contract number or room (`search`), both kept by the page so
 * they hold when it switches parts; running ones show first.
 */
export default function TenantRentalsList({ property, rentals, currency, status, onStatusChange, search, onSearchChange }) {
    const { t, formatNumber } = useTranslation();
    const can = useCan();
    const needle = search.trim().toLowerCase();
    const visible = rentals.filter(
        (rental) => (status === 'all' || rental.status === status) && (needle === '' || rentalWords(rental).some((word) => word?.toLowerCase().includes(needle))),
    );
    const countFor = (key) => (key === 'all' ? rentals.length : rentals.filter((rental) => rental.status === key).length);

    if (rentals.length === 0) {
        return (
            <Card>
                <Empty>
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <KeyRoundIcon />
                        </EmptyMedia>
                        <EmptyTitle>{t('propertyTenantContracts.rentals.empty.title')}</EmptyTitle>
                        <EmptyDescription>{t('propertyTenantContracts.rentals.empty.description')}</EmptyDescription>
                    </EmptyHeader>
                    {can('rentals.create') && (
                        <EmptyContent>
                            <Button variant="outline" nativeButton={false} render={<Link href={route('rentals.create', { property: property.id })} />}>
                                <PlusIcon data-icon="inline-start" />
                                {t('propertyTenantContracts.rentals.newRental')}
                            </Button>
                        </EmptyContent>
                    )}
                </Empty>
            </Card>
        );
    }

    return (
        <section aria-label={t('propertyTenantContracts.rentals.title')} className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <ToggleGroup
                    variant="outline"
                    spacing={0}
                    value={[status]}
                    onValueChange={([value]) => value && onStatusChange(value)}
                    aria-label={t('propertyTenantContracts.rentals.filter')}
                    className="max-w-full overflow-x-auto"
                >
                    {STATUS_FILTERS.map((key) => (
                        <ToggleGroupItem key={key} value={key} className="gap-2 px-3 aria-pressed:bg-primary aria-pressed:text-primary-foreground">
                            {key === 'all' ? t('propertyTenantContracts.all') : t(`finance.rentals.status.${key}`)}
                            <span className="text-xs opacity-70 tabular-nums">{formatNumber(countFor(key))}</span>
                        </ToggleGroupItem>
                    ))}
                </ToggleGroup>
                <ListSearch
                    id="tenant-rentals-search"
                    value={search}
                    onChange={onSearchChange}
                    placeholder={t('propertyTenantContracts.rentals.search')}
                    label={t('propertyTenantContracts.rentals.searchLabel')}
                />
            </div>

            {visible.length === 0 ? (
                <Card>
                    <p className="px-4 py-6 text-center text-sm text-muted-foreground">{t('propertyTenantContracts.rentals.noMatches')}</p>
                </Card>
            ) : (
                <ShortTermRentals property={property} rentals={visible} currency={currency} title={t('propertyTenantContracts.rentals.title')} description={t('propertyTenantContracts.rentals.description')} />
            )}
        </section>
    );
}
