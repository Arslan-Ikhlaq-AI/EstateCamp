import DataTable from '@/Components/DataTable';
import FlashMessages from '@/Components/FlashMessages';
import RecordList, { ListEmpty } from '@/Components/RecordList';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { useSentAt } from '@/hooks/use-sent-at';
import { useTranslation } from '@/hooks/use-translation';
import { Link } from '@inertiajs/react';
import { EyeIcon, FileTextIcon, HistoryIcon } from 'lucide-react';
import { KIND_ICONS, QuotationTabs, RecipientKindTag, SentVia } from './Partials/QuotationBadges';
import { QuotationFigures, QuotationsHeader } from './Partials/QuotationsHeader';

/**
 * Everything the company has sent, latest first: when, which quotation,
 * to whom, by WhatsApp or email, by which user, how often the customer
 * opened it, and the PDF exactly as it went out.
 */
export default function History({ filters, facets, summary, sends }) {
    const { t } = useTranslation();
    const sentAt = useSentAt();

    const columns = [
        {
            id: 'sentAt',
            header: t('quotations.columns.sentAt'),
            cell: (send) => (
                <div className="flex flex-col text-sm">
                    <span className="font-medium whitespace-nowrap">{sentAt(send.sentAt)}</span>
                    <span className="text-xs text-muted-foreground">{send.sentBy}</span>
                </div>
            ),
        },
        {
            id: 'quotation',
            header: t('quotations.columns.quotation'),
            cell: (send) => (
                <div className="flex max-w-72 min-w-0 flex-col">
                    <Link href={route('quotations.show', { quotation: send.quotationId, snapshot: send.id })} dir="auto" className="truncate font-display font-bold text-heading underline-offset-4 hover:text-brand-royal hover:underline">
                        {send.name}
                    </Link>
                    <span className="text-xs text-muted-foreground tabular-nums">{send.number}</span>
                </div>
            ),
        },
        {
            id: 'recipient',
            header: t('quotations.columns.recipient'),
            cell: (send) => (
                <div className="flex max-w-60 min-w-0 flex-col gap-0.5">
                    <span dir="auto" className="truncate font-medium">
                        {send.recipientName}
                    </span>
                    <RecipientKindTag kind={send.recipientKind} />
                </div>
            ),
        },
        { id: 'via', header: t('quotations.columns.via'), cell: (send) => <SentVia send={send} className="max-w-64" /> },
        {
            id: 'opens',
            header: t('quotations.columns.opens'),
            cell: (send) =>
                send.openCount > 0 ? (
                    <div className="flex flex-col text-sm">
                        <span className="flex items-center gap-1.5 font-medium text-success">
                            <EyeIcon className="size-3.5" />
                            {t('quotations.openedTimes', { count: send.openCount })}
                        </span>
                        <span className="text-xs whitespace-nowrap text-muted-foreground">{sentAt(send.lastOpenedAt)}</span>
                    </div>
                ) : (
                    <span className="text-sm text-muted-foreground">{t('quotations.show.notOpened')}</span>
                ),
        },
    ];

    return (
        <DashboardLayout>
            <QuotationsHeader count={summary.total} />

            <FlashMessages />

            <QuotationFigures summary={summary} />

            <QuotationTabs current="history" />

            <RecordList
                routeName="quotations.history"
                filters={filters}
                facets={{ kinds: facets.kinds.map((option) => ({ ...option, label: t(`quotations.kinds.${option.value}`), icon: KIND_ICONS[option.value] })) }}
                labels={{ kinds: t('quotations.history.kinds') }}
                only={['sends', 'facets']}
                paginator={sends}
                searchLabel={t('quotations.history.searchLabel')}
                searchPlaceholder={t('quotations.history.searchPlaceholder')}
                empty={<ListEmpty icon={HistoryIcon} title={t('quotations.history.empty.title')} description={t('quotations.history.empty.description')} />}
            >
                <DataTable
                    columns={columns}
                    rows={sends.data}
                    actions={(send) => (
                        <Button variant="soft" size="sm" nativeButton={false} render={<a href={send.pdfUrl} target="_blank" rel="noopener noreferrer" />}>
                            <FileTextIcon data-icon="inline-start" />
                            {t('quotations.actions.pdf')}
                        </Button>
                    )}
                />
            </RecordList>
        </DashboardLayout>
    );
}
