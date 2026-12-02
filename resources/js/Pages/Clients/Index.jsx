import DataTable from '@/Components/DataTable';
import FlashMessages from '@/Components/FlashMessages';
import { ClientStatusBadge } from '@/Components/LeasingBadges';
import PageHeader from '@/Components/PageHeader';
import RecordList, { ListEmpty, NoCompany } from '@/Components/RecordList';
import RowActions from '@/Components/RowActions';
import StatCard from '@/Components/StatCard';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, Link } from '@inertiajs/react';
import {
    BanknoteIcon,
    Building2Icon,
    CircleCheckIcon,
    CirclePauseIcon,
    EyeIcon,
    FileSignatureIcon,
    IdCardIcon,
    PencilIcon,
    PlusIcon,
    ReceiptIcon,
    UserCheckIcon,
} from 'lucide-react';

const STATUS_ICONS = { active: CircleCheckIcon, inactive: CirclePauseIcon };

/**
 * Clients: the companies that rent from the operator on contracts, with
 * their contracts, the people living under them and what they owe. People
 * renting short-term for themselves are under Individuals.
 */
export default function Index({ company, filters, facets, summary, clients }) {
    const { t, formatNumber, formatCurrency, formatMoney } = useTranslation();
    const can = useCan();
    const title = t('leasing.clients.title');

    const addButton = can('clients.create') && (
        <Button nativeButton={false} render={<Link href={route('clients.create')} />}>
            <PlusIcon data-icon="inline-start" />
            {t('leasing.clients.add')}
        </Button>
    );

    const columns = [
        {
            id: 'name',
            header: t('leasing.clients.columns.client'),
            cell: (client) => (
                <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-cyan/10 text-brand-ink">
                        <Building2Icon className="size-4.5" />
                    </span>
                    <div className="flex min-w-0 flex-col">
                        <span className="flex items-center gap-1.5">
                            <Link href={route('clients.show', client.id)} dir="auto" className="truncate font-medium underline-offset-4 hover:text-brand-ink hover:underline">
                                {client.name}
                            </Link>
                            {client.status !== 'active' && <ClientStatusBadge status={client.status} />}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">{client.contactPerson || '—'}</span>
                    </div>
                </div>
            ),
        },
        {
            id: 'contact',
            header: t('leasing.clients.columns.contact'),
            cell: (client) => (
                <div className="flex flex-col text-sm">
                    <span className="tabular-nums">{client.phone || '—'}</span>
                    <span className="text-xs text-muted-foreground">{client.email}</span>
                </div>
            ),
        },
        { id: 'contracts', header: t('leasing.clients.columns.contracts'), cell: (client) => formatNumber(client.activeContracts) },
        {
            id: 'people',
            header: t('leasing.clients.columns.people'),
            align: 'end',
            cell: (client) => (
                <div className="flex flex-col items-end">
                    <span className="font-medium tabular-nums">{formatNumber(client.people)}</span>
                    {client.people > 0 && (
                        <span className="text-xs text-muted-foreground tabular-nums">{t('leasing.clients.named', { count: formatNumber(client.occupants) })}</span>
                    )}
                </div>
            ),
        },
        {
            id: 'balance',
            header: t('leasing.clients.columns.balance'),
            align: 'end',
            cell: (client) => (
                <span className={cn('font-medium tabular-nums', client.balance > 0 && 'text-destructive')}>
                    {client.balance > 0 ? formatMoney(client.balance, company.currency) : '—'}
                </span>
            ),
        },
    ];

    return (
        <DashboardLayout>
            <Head title={title} />

            <PageHeader
                breadcrumbs={[{ label: t('nav.tenants') }, { label: title }]}
                title={title}
                count={summary?.clients}
                description={t('leasing.clients.description')}
                actions={company && addButton}
            />

            <FlashMessages />

            {company === null ? (
                <NoCompany icon={Building2Icon} />
            ) : (
                <>
                    <section aria-label={t('leasing.clients.stats.label')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                        <StatCard
                            icon={Building2Icon}
                            label={t('leasing.clients.stats.clients')}
                            value={formatNumber(summary.clients)}
                            detail={t('leasing.clients.stats.clientsDetail', { count: formatNumber(summary.withContracts) })}
                        />
                        <StatCard
                            icon={FileSignatureIcon}
                            label={t('leasing.clients.stats.contracts')}
                            value={formatNumber(summary.activeContracts)}
                            detail={t('leasing.clients.stats.contractsDetail')}
                        />
                        <StatCard
                            icon={UserCheckIcon}
                            label={t('leasing.clients.stats.people')}
                            value={formatNumber(summary.people)}
                            detail={t('leasing.clients.stats.peopleDetail', { count: formatNumber(summary.occupants) })}
                            meter={summary.people > 0 ? Math.min(100, (summary.occupants / summary.people) * 100) : undefined}
                            href={can('occupants.view') ? route('occupants.index') : undefined}
                        />
                        <StatCard
                            icon={BanknoteIcon}
                            tone={summary.overdue > 0 ? 'warning' : 'primary'}
                            label={t('leasing.clients.stats.receivable')}
                            value={formatCurrency(summary.receivable, company.currency)}
                            detail={t('leasing.clients.stats.receivableDetail', { amount: formatCurrency(summary.overdue, company.currency) })}
                        />
                    </section>

                    <RecordList
                        routeName="clients.index"
                        filters={filters}
                        facets={{
                            status: facets.status.map((option) => ({ ...option, label: t(`leasing.status.client.${option.value}`), icon: STATUS_ICONS[option.value] })),
                        }}
                        labels={{ status: t('leasing.common.status') }}
                        only={['clients', 'facets']}
                        paginator={clients}
                        searchLabel={t('leasing.clients.searchLabel')}
                        searchPlaceholder={t('leasing.clients.searchPlaceholder')}
                        empty={<ListEmpty icon={Building2Icon} title={t('leasing.clients.empty.title')} description={t('leasing.clients.empty.description')} action={addButton} />}
                    >
                        <DataTable
                            columns={columns}
                            rows={clients.data}
                            actions={(client) => (
                                <RowActions
                                    label={client.name}
                                    items={[
                                        { label: t('leasing.common.view'), href: route('clients.show', client.id), icon: EyeIcon, permission: 'clients.view' },
                                        { label: t('leasing.common.edit'), href: route('clients.edit', client.id), icon: PencilIcon, permission: 'clients.edit' },
                                        { label: t('leasing.contracts.add'), href: route('contracts.create', { client: client.id }), icon: FileSignatureIcon, permission: 'contracts.create' },
                                        ...(client.people > 0
                                            ? [{ label: t('leasing.clients.actions.occupants'), href: route('occupants.index', { search: client.name }), icon: IdCardIcon, permission: 'occupants.view' }]
                                            : []),
                                        { label: t('leasing.payments.add'), href: route('payments.create', { client: client.id }), icon: ReceiptIcon, permission: 'payments_received.create' },
                                    ]}
                                />
                            )}
                        />
                    </RecordList>
                </>
            )}
        </DashboardLayout>
    );
}
