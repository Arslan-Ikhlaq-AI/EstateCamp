import ActionDialog from '@/Components/ActionDialog';
import DataTable from '@/Components/DataTable';
import FlashMessages from '@/Components/FlashMessages';
import RecordList, { ListEmpty } from '@/Components/RecordList';
import RowActions from '@/Components/RowActions';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { useCan } from '@/hooks/use-can';
import { useSentAt } from '@/hooks/use-sent-at';
import { useTranslation } from '@/hooks/use-translation';
import { Link, router } from '@inertiajs/react';
import { CopyPlusIcon, EyeIcon, FilePenLineIcon, LayoutTemplateIcon, PencilIcon, PlusIcon, ScrollTextIcon, SendIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { QuotationStatusBadge, QuotationTabs, RecipientKindTag } from './Partials/QuotationBadges';
import { QuotationFigures, QuotationsHeader } from './Partials/QuotationsHeader';

const STATUS_ICONS = { draft: FilePenLineIcon, sent: SendIcon };

/**
 * The company's quotations: drafts and sent ones, searched and filtered by
 * status and type. A row opens the quotation with its history; drafts open
 * in the editor. A company without a type yet is shown how to start.
 */
export default function Index({ filters, facets, summary, hasTypes, quotations }) {
    const { t, formatNumber } = useTranslation();
    const can = useCan();
    const sentAt = useSentAt();
    const [deleting, setDeleting] = useState(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const canWrite = can('quotations.create');
    const hrefOf = (quotation) => (quotation.status === 'draft' && canWrite ? route('quotations.edit', quotation.id) : route('quotations.show', quotation.id));

    const columns = [
        {
            id: 'quotation',
            header: t('quotations.columns.quotation'),
            cell: (quotation) => (
                <div className="flex max-w-80 min-w-0 flex-col">
                    <Link href={hrefOf(quotation)} dir="auto" className="truncate font-display font-bold text-heading underline-offset-4 hover:text-brand-royal hover:underline">
                        {quotation.name}
                    </Link>
                    <span className="text-xs text-muted-foreground tabular-nums">{quotation.number}</span>
                </div>
            ),
        },
        { id: 'type', header: t('quotations.columns.type'), cell: (quotation) => <span dir="auto">{quotation.type ?? '—'}</span> },
        {
            id: 'recipient',
            header: t('quotations.columns.recipient'),
            cell: (quotation) =>
                quotation.recipientName ? (
                    <div className="flex max-w-60 min-w-0 flex-col gap-0.5">
                        <span dir="auto" className="truncate font-medium">
                            {quotation.recipientName}
                        </span>
                        <RecipientKindTag kind={quotation.recipientKind} />
                    </div>
                ) : (
                    <span className="text-muted-foreground">—</span>
                ),
        },
        { id: 'status', header: t('quotations.columns.status'), cell: (quotation) => <QuotationStatusBadge status={quotation.status} /> },
        {
            id: 'sent',
            header: t('quotations.columns.sent'),
            cell: (quotation) =>
                quotation.lastSentAt ? (
                    <div className="flex flex-col text-sm">
                        <span className="whitespace-nowrap">{sentAt(quotation.lastSentAt)}</span>
                        <span className="text-xs text-muted-foreground">{t('quotations.sentTimes', { count: quotation.sendCount })}</span>
                    </div>
                ) : (
                    <span className="text-sm text-muted-foreground">{t('quotations.notSent')}</span>
                ),
        },
        {
            id: 'opens',
            header: t('quotations.columns.opens'),
            cell: (quotation) =>
                quotation.opens > 0 ? (
                    <span className="flex items-center gap-1.5 text-sm font-medium text-success">
                        <EyeIcon className="size-3.5" />
                        {formatNumber(quotation.opens)}
                    </span>
                ) : (
                    <span className="text-muted-foreground">—</span>
                ),
        },
        {
            id: 'updated',
            header: t('quotations.columns.updated'),
            cell: (quotation) => (
                <div className="flex flex-col text-sm">
                    <span className="whitespace-nowrap">{sentAt(quotation.updatedAt)}</span>
                    <span className="text-xs text-muted-foreground">{quotation.createdBy}</span>
                </div>
            ),
        },
    ];

    return (
        <DashboardLayout>
            <QuotationsHeader count={summary.total} />

            <FlashMessages errorKeys={['quotation']} />

            <QuotationFigures summary={summary} />

            <QuotationTabs current="quotations" />

            <RecordList
                routeName="quotations.index"
                filters={filters}
                facets={{
                    status: facets.status.map((option) => ({ ...option, label: t(`quotations.status.${option.value}`), icon: STATUS_ICONS[option.value] })),
                    types: facets.types,
                }}
                labels={{ status: t('quotations.columns.status'), types: t('quotations.columns.type') }}
                only={['quotations', 'facets', 'summary']}
                paginator={quotations}
                searchLabel={t('quotations.searchLabel')}
                searchPlaceholder={t('quotations.searchPlaceholder')}
                empty={
                    hasTypes ? (
                        <ListEmpty
                            icon={ScrollTextIcon}
                            title={t('quotations.empty.title')}
                            description={t('quotations.empty.description')}
                            action={
                                canWrite && (
                                    <Button nativeButton={false} render={<Link href={route('quotations.create')} />}>
                                        <PlusIcon data-icon="inline-start" />
                                        {t('quotations.new')}
                                    </Button>
                                )
                            }
                        />
                    ) : (
                        <ListEmpty
                            icon={LayoutTemplateIcon}
                            title={t('quotations.empty.noTypesTitle')}
                            description={t(can('quotations.types') ? 'quotations.empty.noTypesDescription' : 'quotations.create.noTypes.ask')}
                            action={
                                can('quotations.types') && (
                                    <Button nativeButton={false} render={<Link href={route('quotation-types.create')} />}>
                                        <PlusIcon data-icon="inline-start" />
                                        {t('quotations.types.add')}
                                    </Button>
                                )
                            }
                        />
                    )
                }
            >
                <DataTable
                    columns={columns}
                    rows={quotations.data}
                    actions={(quotation) => (
                        <RowActions
                            label={quotation.number}
                            items={[
                                { label: t('quotations.actions.view'), href: route('quotations.show', quotation.id), icon: EyeIcon },
                                {
                                    label: t(quotation.status === 'draft' ? 'quotations.actions.continue' : 'quotations.actions.sendAgain'),
                                    href: route('quotations.edit', quotation.id),
                                    icon: quotation.status === 'draft' ? PencilIcon : SendIcon,
                                    permission: 'quotations.create',
                                },
                                {
                                    label: t('quotations.actions.duplicate'),
                                    onClick: () => router.post(route('quotations.duplicate', quotation.id)),
                                    icon: CopyPlusIcon,
                                    permission: 'quotations.create',
                                },
                                ...(quotation.status === 'draft'
                                    ? [{ label: t('quotations.actions.delete'), onClick: () => setDeleting(quotation), icon: Trash2Icon, variant: 'destructive', permission: 'quotations.create' }]
                                    : []),
                            ]}
                        />
                    )}
                />
            </RecordList>

            <ActionDialog
                open={deleting !== null}
                onOpenChange={(open) => !open && setDeleting(null)}
                title={t('quotations.delete.title', { number: deleting?.number ?? '' })}
                description={t('quotations.delete.description')}
                submitLabel={t('quotations.actions.delete')}
                destructive
                processing={isDeleting}
                onSubmit={() =>
                    router.delete(route('quotations.destroy', deleting.id), {
                        preserveScroll: true,
                        onStart: () => setIsDeleting(true),
                        onFinish: () => {
                            setIsDeleting(false);
                            setDeleting(null);
                        },
                    })
                }
            />
        </DashboardLayout>
    );
}
