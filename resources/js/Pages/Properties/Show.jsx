import { SectionCard } from '@/Components/DetailCards';
import FlashMessages from '@/Components/FlashMessages';
import PageHeader from '@/Components/PageHeader';
import RentFreeBanner from '@/Components/RentFreeBanner';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { Head, Link } from '@inertiajs/react';
import { FolderOpenIcon, PencilIcon, UsersIcon } from 'lucide-react';
import DocumentsOnFile from '../HeadLeases/Partials/DocumentsOnFile';
import ClientShares from './Partials/ClientShares';
import HeadLeases from './Partials/HeadLeases';
import MoneyOverYear from './Partials/MoneyOverYear';
import OccupancyRent from './Partials/OccupancyRent';
import { ClientContracts } from './Partials/PropertyContracts';
import { StatusBadge } from './Partials/PropertyBadges';
import PropertyFacts from './Partials/PropertyFacts';
import PropertyMeters from './Partials/PropertyMeters';
import ShortTermRentals from './Partials/ShortTermRentals';
import UpkeepPanel from './Partials/UpkeepPanel';

/**
 * The documents filed for the property, with a way to manage them.
 */
function Documents({ property, documents }) {
    const { t } = useTranslation();
    const can = useCan();

    return (
        <SectionCard
            icon={FolderOpenIcon}
            iconTone="navy"
            title={t('propertyShow.documents.title')}
            description={t('propertyShow.documents.description')}
            action={
                can('properties.edit') && (
                    <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`${route('properties.edit', property.id)}#step-documents`} />}>
                        {t('propertyShow.documents.manage')}
                    </Button>
                )
            }
        >
            {documents.length > 0 ? <DocumentsOnFile documents={documents} /> : <p className="text-sm text-muted-foreground">{t('propertyShow.documents.empty')}</p>}
        </SectionCard>
    );
}

/**
 * One property, top to bottom: the landlord's free months on its lease
 * and its electricity and water meters up front, then what and where it is, how full it is with
 * this month's rent and who rents here; then the landlord with every head
 * lease and its cheques, every client contract with its cheques (both
 * payable, cancellable and recordable in place) and the short-term
 * rentals; then who rents what, its money over the year, its upkeep, and
 * last its documents. Cheques, money and maintenance show only to those
 * who may open their pages.
 */
export default function Show({
    property,
    rent,
    tenancy,
    landlord,
    leases,
    contracts,
    contractCheques,
    chequeStatuses,
    banks,
    clients,
    rentals,
    money,
    upkeep,
    documents,
    meters,
    currency,
}) {
    const { t, tOr } = useTranslation();
    const can = useCan();
    const type = property.type ? tOr(`propertyTypes.${property.typeSlug}`, property.type) : null;
    const hasLeaseSide = Boolean(landlord) || leases.length > 0 || property.ownership === 'leased';

    return (
        <DashboardLayout>
            <Head title={property.name} />

            <PageHeader
                breadcrumbs={[{ label: t('properties.title'), href: route('properties.index') }, { label: property.name }]}
                title={property.name}
                badge={<StatusBadge status={property.status} />}
                description={[property.code, type, property.city].filter(Boolean).join(' · ')}
                actions={
                    can('properties.edit') && (
                        <Button variant="outline" nativeButton={false} render={<Link href={route('properties.edit', property.id)} />}>
                            <PencilIcon data-icon="inline-start" />
                            {t('propertyShow.edit')}
                        </Button>
                    )
                }
            />

            <FlashMessages errorKeys={['action', 'cheque']} />

            {property.lease?.rentFree && <RentFreeBanner lease={property.lease} showNumber />}

            <PropertyMeters property={property} meters={meters} currency={currency} />

            <PropertyFacts property={property} />

            <OccupancyRent property={property} rent={rent} tenancy={tenancy} currency={currency} />

            {hasLeaseSide && <HeadLeases property={property} landlord={landlord} leases={leases} chequeStatuses={chequeStatuses} banks={banks} currency={currency} />}

            <ClientContracts property={property} contracts={contracts} summary={contractCheques} chequeStatuses={chequeStatuses} banks={banks} currency={currency} />

            {rentals.length > 0 && <ShortTermRentals property={property} rentals={rentals} currency={currency} />}

            <SectionCard icon={UsersIcon} title={t('propertyShow.clients.title')} description={t('propertyShow.clients.description')}>
                <ClientShares property={property} clients={clients} currency={currency} />
            </SectionCard>

            {money && <MoneyOverYear property={property} money={money} currency={currency} />}

            {upkeep && <UpkeepPanel property={property} upkeep={upkeep} />}

            <Documents property={property} documents={documents} />
        </DashboardLayout>
    );
}
