import DataTable from '@/Components/DataTable';
import FlashMessages from '@/Components/FlashMessages';
import PageHeader from '@/Components/PageHeader';
import RecordList, { ListEmpty, NoCompany } from '@/Components/RecordList';
import RowActions from '@/Components/RowActions';
import StatCard from '@/Components/StatCard';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { Head, Link } from '@inertiajs/react';
import {
    ArrowDownIcon,
    ArrowRightLeftIcon,
    ArrowUpIcon,
    BanknoteIcon,
    Building2Icon,
    ChevronDownIcon,
    CircleCheckIcon,
    EyeIcon,
    FileTextIcon,
    HandCoinsIcon,
    HourglassIcon,
    PencilIcon,
    PlusIcon,
    SirenIcon,
    StampIcon,
    WrenchIcon,
} from 'lucide-react';
import { useState } from 'react';
import { MaintenanceStatusBadge, PriorityBadge, STAGE_ICONS, useLookupNames, useUnitLabel } from '@/Components/MaintenanceBadges';
import PayBillDialog, { billFromJob } from '@/Pages/MaintenanceBills/Partials/PayBillDialog';
import StatusChangeDialog from './Partials/StatusChangeDialog';

const PRIORITY_ICONS = { low: ArrowDownIcon, high: ArrowUpIcon, urgent: SirenIcon };

/**
 * Whether a job's bill can be paid: not paid yet, not cancelled, and
 * either costed or finished.
 */
const isPayable = (job) => !job.isPaid && job.status.stage !== 'cancelled' && (job.amount > 0 || job.status.stage === 'completed');

export default function Index({ company, filters, facets, summary, statuses, paymentMethods, jobs }) {
    const { t, formatNumber, formatMoney, formatCurrency, formatDate, tOr } = useTranslation();
    const can = useCan();
    const { categoryName, statusName } = useLookupNames();
    const unitLabel = useUnitLabel();
    const [dialog, setDialog] = useState(null);
    const closeDialog = (open) => !open && setDialog(null);
    const title = t('maintenance.title');

    const addButton = can('maintenance.create') && (
        <Button nativeButton={false} render={<Link href={route('maintenance.create')} />}>
            <PlusIcon data-icon="inline-start" />
            {t('maintenance.add')}
        </Button>
    );

    const columns = [
        {
            id: 'job',
            header: t('maintenance.columns.job'),
            cell: (job) => (
                <div className="flex min-w-0 flex-col">
                    <Link href={route('maintenance.show', job.id)} dir="auto" className="max-w-72 truncate font-medium underline-offset-4 hover:text-brand-ink hover:underline">
                        {job.title}
                    </Link>
                    <span className="text-xs text-muted-foreground tabular-nums">
                        {job.number} · {categoryName(job.category)}
                    </span>
                </div>
            ),
        },
        {
            id: 'location',
            header: t('maintenance.columns.location'),
            cell: (job) => (
                <div className="flex max-w-56 min-w-0 flex-col">
                    <span dir="auto" className="truncate text-sm font-medium">
                        {unitLabel(job, { withLocation: false })}
                    </span>
                    <span dir="auto" className="truncate text-xs text-muted-foreground">
                        {[job.property?.name, job.location].filter(Boolean).join(' · ')}
                    </span>
                </div>
            ),
        },
        { id: 'priority', header: t('maintenance.columns.priority'), cell: (job) => <PriorityBadge priority={job.priority} /> },
        { id: 'reported', header: t('maintenance.columns.reported'), cell: (job) => <span className="text-sm tabular-nums">{formatDate(job.reportedOn)}</span> },
        {
            id: 'status',
            header: t('maintenance.columns.status'),
            cell: (job) =>
                can('maintenance.edit') ? (
                    <button
                        type="button"
                        onClick={() => setDialog({ type: 'status', job })}
                        aria-label={t('maintenance.actions.changeStatusOf', { number: job.number, status: statusName(job.status) })}
                        className="group/status -m-1 inline-flex items-center gap-1 rounded-lg p-1 transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                    >
                        <MaintenanceStatusBadge status={job.status} />
                        <ChevronDownIcon aria-hidden="true" className="size-3.5 text-muted-foreground group-hover/status:text-foreground" />
                    </button>
                ) : (
                    <MaintenanceStatusBadge status={job.status} />
                ),
        },
        {
            id: 'cost',
            header: t('maintenance.columns.cost'),
            align: 'end',
            cell: (job) =>
                job.amount === null ? (
                    <span className="text-muted-foreground">—</span>
                ) : (
                    <div className="flex flex-col items-end">
                        <span className="font-semibold tabular-nums">{formatMoney(job.amount, company.currency)}</span>
                        <span className={job.isPaid ? 'text-xs text-success' : 'text-xs text-warning'}>
                            {job.isPaid ? t('maintenance.paid') : t('maintenance.unpaid')}
                            {job.hasInvoice && <FileTextIcon className="ms-1 inline size-3 align-[-1px]" aria-label={t('maintenance.invoice.onFile')} />}
                        </span>
                    </div>
                ),
        },
    ];

    return (
        <DashboardLayout>
            <Head title={title} />

            <PageHeader breadcrumbs={[{ label: title }]} title={title} count={jobs?.total} description={t('maintenance.description')} actions={company && addButton} />

            <FlashMessages />

            {company === null ? (
                <NoCompany icon={WrenchIcon} />
            ) : (
                <>
                    <section aria-label={t('maintenance.stats.label')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                        <StatCard
                            icon={WrenchIcon}
                            label={t('maintenance.stats.open')}
                            value={formatNumber(summary.open)}
                            detail={t('maintenance.stats.openDetail', { inProgress: summary.inProgress, urgent: summary.urgent })}
                        />
                        <StatCard
                            icon={CircleCheckIcon}
                            tone="success"
                            label={t('maintenance.stats.completed')}
                            value={formatNumber(summary.completedThisMonth)}
                            detail={t('maintenance.stats.completedDetail')}
                        />
                        <StatCard
                            icon={BanknoteIcon}
                            tone="gold"
                            label={t('maintenance.stats.spent')}
                            value={formatCurrency(summary.spentThisMonth, company.currency)}
                            detail={t('maintenance.stats.spentDetail', { amount: formatCurrency(summary.spentThisYear, company.currency) })}
                        />
                        <StatCard
                            icon={HourglassIcon}
                            tone="warning"
                            label={t('maintenance.stats.unpaid')}
                            value={formatCurrency(summary.unpaid.amount, company.currency)}
                            detail={summary.unpaid.count > 0 ? t('maintenance.stats.unpaidDetail', { count: summary.unpaid.count }) : t('maintenance.stats.nothingUnpaid')}
                        />
                    </section>

                    <RecordList
                        routeName="maintenance.index"
                        filters={filters}
                        facets={{
                            status: facets.status.map((option) => ({
                                ...option,
                                label: tOr(`maintenance.statusNames.${option.value}`, option.label),
                                icon: STAGE_ICONS[option.stage],
                            })),
                            category: facets.category.map((option) => ({ ...option, label: tOr(`maintenance.categoryNames.${option.value}`, option.label) })),
                            priority: facets.priority.map((option) => ({ ...option, label: t(`maintenance.priorities.${option.value}`), icon: PRIORITY_ICONS[option.value] })),
                            properties: facets.properties.map((option) => ({ ...option, icon: Building2Icon })),
                        }}
                        labels={{
                            status: t('maintenance.filters.status'),
                            category: t('maintenance.filters.category'),
                            priority: t('maintenance.filters.priority'),
                            properties: t('maintenance.filters.properties'),
                        }}
                        only={['jobs', 'facets']}
                        paginator={jobs}
                        searchLabel={t('maintenance.searchLabel')}
                        searchPlaceholder={t('maintenance.searchPlaceholder')}
                        empty={<ListEmpty icon={WrenchIcon} title={t('maintenance.empty.title')} description={t('maintenance.empty.description')} action={addButton} />}
                    >
                        <DataTable
                            columns={columns}
                            rows={jobs.data}
                            actions={(job) => (
                                <RowActions
                                    label={t('maintenance.actions.menu', { number: job.number })}
                                    items={[
                                        { label: t('maintenance.actions.view'), href: route('maintenance.show', job.id), icon: EyeIcon, permission: 'maintenance.view' },
                                        { label: t('maintenance.actions.edit'), href: route('maintenance.edit', job.id), icon: PencilIcon, permission: 'maintenance.edit' },
                                        {
                                            label: t('maintenance.actions.changeStatus'),
                                            onClick: () => setDialog({ type: 'status', job }),
                                            icon: ArrowRightLeftIcon,
                                            permission: 'maintenance.edit',
                                        },
                                        isPayable(job) && {
                                            label: t('finance.bills.actions.pay'),
                                            onClick: () => setDialog({ type: 'pay', job }),
                                            icon: HandCoinsIcon,
                                            permission: 'maintenance_bills.pay',
                                        },
                                        job.voucher_number && {
                                            label: t('finance.bills.actions.voucher'),
                                            href: route('maintenance-bills.voucher', job.id),
                                            icon: StampIcon,
                                            permission: 'maintenance_bills.view',
                                        },
                                    ].filter(Boolean)}
                                />
                            )}
                        />
                    </RecordList>
                </>
            )}

            {dialog?.type === 'status' && (
                <StatusChangeDialog key={dialog.job.id} job={dialog.job} statuses={statuses} paymentMethods={paymentMethods} currency={company.currency} open onOpenChange={closeDialog} />
            )}
            {dialog?.type === 'pay' && (
                <PayBillDialog key={dialog.job.id} bill={billFromJob(dialog.job)} currency={company.currency} paymentMethods={paymentMethods} open onOpenChange={closeDialog} />
            )}
        </DashboardLayout>
    );
}
