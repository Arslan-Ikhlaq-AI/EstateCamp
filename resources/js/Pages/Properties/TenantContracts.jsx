import FlashMessages from '@/Components/FlashMessages';
import { ListSearch } from '@/Components/ListToolbar';
import PageHeader from '@/Components/PageHeader';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { Head, Link } from '@inertiajs/react';
import { ChevronsDownUpIcon, ChevronsUpDownIcon, FilePlusIcon, FileSignatureIcon, KeyRoundIcon } from 'lucide-react';
import { useState } from 'react';
import TenantClientCard from './Partials/TenantClientCard';
import TenantContractsSummary from './Partials/TenantContractsSummary';
import TenantContractsTabs, { PartHeading } from './Partials/TenantContractsTabs';
import TenantRentalsList from './Partials/TenantRentalsList';

const STATUS_FILTERS = ['all', 'active', 'draft', 'ended', 'terminated'];

const TABS = ['all', 'contracts', 'short', 'summary'];

/**
 * The part of the page to open with: the one the address names, else everything.
 */
const initialTab = (rentals) => {
    const named = new URLSearchParams(window.location.search).get('tab');

    return TABS.includes(named) && (named !== 'short' || rentals) ? named : 'all';
};

const isLive = (contract) => contract.status === 'active' || contract.status === 'draft';

/**
 * What a search finds a client by, and a contract by: its number and
 * Ejari, the rooms, apartments and shops it rents here and its cheque numbers.
 */
const clientWords = (client) => [client.name, client.contactPerson, client.phone, client.email, client.tradeLicenseNumber, client.idNumber];

const contractWords = (contract) => [
    contract.number,
    contract.ejariNumber,
    ...contract.lines.flatMap((line) => [line.roomNumber, line.apartmentNumber, line.shopNumber]),
    ...contract.cheques.map((cheque) => cheque.chequeNumber),
];

/**
 * Everyone renting in a property. A slim bar on top shows everything at
 * once, or one part: client contracts — each client with how to reach them
 * and each of their contracts, its terms, units here, documents and cheques
 * (folded until asked for); short-term contracts (`rentals`, null to those
 * who may not see them); or the summary of cheques, contracts and rentals.
 * Running and draft contracts start open. The filters of a list carry over
 * between everything and that list alone.
 */
export default function TenantContracts({ property, clients, summary, rentals, chequeStatuses, banks, currency }) {
    const { t, tOr, formatNumber } = useTranslation();
    const can = useCan();
    const [status, setStatus] = useState('all');
    const [search, setSearch] = useState('');
    const [rentalStatus, setRentalStatus] = useState('all');
    const [rentalSearch, setRentalSearch] = useState('');
    const [tab, setTab] = useState(() => initialTab(rentals));
    const [openIds, setOpenIds] = useState(() => clients.flatMap((client) => client.contracts.filter(isLive).map((contract) => contract.id)));
    const type = property.type ? tOr(`propertyTypes.${property.typeSlug}`, property.type) : null;
    const place = [property.area, property.city].filter(Boolean).join(', ');
    const contractTotal = Object.values(summary.contracts).reduce((sum, count) => sum + count, 0);

    const needle = search.trim().toLowerCase();
    const matches = (words) => words.some((word) => word?.toLowerCase().includes(needle));
    const visible = clients
        .map((client) => {
            const clientMatches = needle === '' || matches(clientWords(client));

            return {
                client,
                contracts: client.contracts.filter((contract) => (status === 'all' || contract.status === status) && (clientMatches || matches(contractWords(contract)))),
            };
        })
        .filter(({ contracts }) => contracts.length > 0);
    const visibleIds = visible.flatMap(({ contracts }) => contracts.map((contract) => contract.id));
    const allOpen = visibleIds.length > 0 && visibleIds.every((id) => openIds.includes(id));
    const toggleAll = () => setOpenIds((ids) => (allOpen ? ids.filter((id) => !visibleIds.includes(id)) : [...new Set([...ids, ...visibleIds])]));
    const setOpen = (id, isOpen) => setOpenIds((ids) => (isOpen ? [...ids, id] : ids.filter((openId) => openId !== id)));
    const changeTab = (value) => {
        const url = new URL(window.location.href);

        if (value === 'all') {
            url.searchParams.delete('tab');
        } else {
            url.searchParams.set('tab', value);
        }

        window.history.replaceState(window.history.state, '', url);
        setTab(value);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    const counts = { all: null, contracts: contractTotal, ...(rentals ? { short: rentals.length } : {}), summary: null };

    const contractsPart =
        clients.length === 0 ? (
            <Card>
                <Empty>
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <FileSignatureIcon />
                        </EmptyMedia>
                        <EmptyTitle>{t('propertyTenantContracts.empty.title')}</EmptyTitle>
                        <EmptyDescription>{t('propertyTenantContracts.empty.description')}</EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent>
                        {can('contracts.create') && (
                            <Button variant="outline" nativeButton={false} render={<Link href={route('contracts.create')} />}>
                                <FilePlusIcon data-icon="inline-start" />
                                {t('propertyShow.newContract')}
                            </Button>
                        )}
                    </EmptyContent>
                </Empty>
            </Card>
        ) : (
            <section aria-label={t('propertyTenantContracts.listLabel')} className="flex flex-col gap-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <ToggleGroup
                        variant="outline"
                        spacing={0}
                        value={[status]}
                        onValueChange={([value]) => value && setStatus(value)}
                        aria-label={t('propertyTenantContracts.filter')}
                        className="max-w-full overflow-x-auto"
                    >
                        {STATUS_FILTERS.map((key) => (
                            <ToggleGroupItem key={key} value={key} className="gap-2 px-3 aria-pressed:bg-primary aria-pressed:text-primary-foreground">
                                {key === 'all' ? t('propertyTenantContracts.all') : t(`leasing.status.contract.${key}`)}
                                <span className="text-xs opacity-70 tabular-nums">{formatNumber(key === 'all' ? contractTotal : summary.contracts[key])}</span>
                            </ToggleGroupItem>
                        ))}
                    </ToggleGroup>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <ListSearch
                            id="tenant-contracts-search"
                            value={search}
                            onChange={setSearch}
                            placeholder={t('propertyTenantContracts.search')}
                            label={t('propertyTenantContracts.searchLabel')}
                        />
                        <Button variant="outline" onClick={toggleAll} disabled={visibleIds.length === 0} className="shrink-0">
                            {allOpen ? <ChevronsDownUpIcon data-icon="inline-start" /> : <ChevronsUpDownIcon data-icon="inline-start" />}
                            {allOpen ? t('propertyTenantContracts.collapseAll') : t('propertyTenantContracts.expandAll')}
                        </Button>
                    </div>
                </div>

                {visible.length === 0 ? (
                    <Card>
                        <p className="px-4 py-6 text-center text-sm text-muted-foreground">{t('propertyTenantContracts.noMatches')}</p>
                    </Card>
                ) : (
                    visible.map(({ client, contracts }) => (
                        <TenantClientCard
                            key={client.id}
                            client={client}
                            contracts={contracts}
                            currency={currency}
                            openIds={openIds}
                            onOpenChange={setOpen}
                            chequeStatuses={chequeStatuses}
                            banks={banks}
                        />
                    ))
                )}
            </section>
        );
    const rentalsPart = rentals && (
        <TenantRentalsList
            property={property}
            rentals={rentals}
            currency={currency}
            status={rentalStatus}
            onStatusChange={setRentalStatus}
            search={rentalSearch}
            onSearchChange={setRentalSearch}
        />
    );
    const summaryPart = <TenantContractsSummary summary={summary} rentals={rentals} currency={currency} />;

    return (
        <DashboardLayout>
            <Head title={`${t('propertyTenantContracts.title')} · ${property.name}`} />

            <PageHeader
                breadcrumbs={[
                    { label: t('properties.title'), href: route('properties.index') },
                    { label: property.name, href: route('properties.show', property.id) },
                    { label: t('propertyTenantContracts.title') },
                ]}
                title={t('propertyTenantContracts.title')}
                description={[property.name, property.code, type, place].filter(Boolean).join(' · ')}
                actions={
                    <>
                        {rentals && can('rentals.create') && (
                            <Button variant="outline" nativeButton={false} render={<Link href={route('rentals.create', { property: property.id })} />}>
                                <KeyRoundIcon data-icon="inline-start" />
                                {t('propertyTenantContracts.rentals.newRental')}
                            </Button>
                        )}
                        {can('contracts.create') && (
                            <Button variant="brand" nativeButton={false} render={<Link href={route('contracts.create')} />}>
                                <FilePlusIcon data-icon="inline-start" />
                                {t('propertyShow.newContract')}
                            </Button>
                        )}
                    </>
                }
            />

            <FlashMessages />

            <Tabs value={tab} onValueChange={changeTab} className="flex-col gap-6">
                <TenantContractsTabs counts={counts} />

                <TabsContent value="all" className="flex flex-col gap-10">
                    <section aria-labelledby="part-contracts" className="flex flex-col gap-4">
                        <PartHeading id="part-contracts" part="contracts" count={contractTotal} description={t('propertyTenantContracts.tabs.contractsHint')} onShowOnly={() => changeTab('contracts')} />
                        {contractsPart}
                    </section>
                    {rentals && (
                        <section aria-labelledby="part-short" className="flex flex-col gap-4">
                            <PartHeading id="part-short" part="short" count={rentals.length} description={t('propertyTenantContracts.tabs.shortHint')} onShowOnly={() => changeTab('short')} />
                            {rentalsPart}
                        </section>
                    )}
                    <section aria-labelledby="part-summary" className="flex flex-col gap-4">
                        <PartHeading id="part-summary" part="summary" description={t('propertyTenantContracts.tabs.summaryHint')} onShowOnly={() => changeTab('summary')} />
                        {summaryPart}
                    </section>
                </TabsContent>

                <TabsContent value="contracts" className="flex flex-col gap-6">
                    {contractsPart}
                </TabsContent>

                {rentals && (
                    <TabsContent value="short" className="flex flex-col gap-6">
                        {rentalsPart}
                    </TabsContent>
                )}

                <TabsContent value="summary" className="flex flex-col gap-6">
                    {summaryPart}
                </TabsContent>
            </Tabs>
        </DashboardLayout>
    );
}
