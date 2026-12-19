import PageHeader from '@/Components/PageHeader';
import StatCard from '@/Components/StatCard';
import { Button } from '@/components/ui/button';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { Head, Link } from '@inertiajs/react';
import { EyeIcon, FilePenLineIcon, LayoutTemplateIcon, MessageCircleIcon, PlusIcon, ScrollTextIcon, SendIcon } from 'lucide-react';

/**
 * The four figures above the quotation lists: every quotation, the drafts,
 * those sent, and how often customers opened what they were sent.
 */
export function QuotationFigures({ summary }) {
    const { t, formatNumber } = useTranslation();

    return (
        <section aria-label={t('quotations.stats.label')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatCard icon={ScrollTextIcon} label={t('quotations.stats.total')} value={formatNumber(summary.total)} detail={t('quotations.stats.totalDetail')} />
            <StatCard icon={FilePenLineIcon} tone="warning" label={t('quotations.stats.drafts')} value={formatNumber(summary.drafts)} detail={t('quotations.stats.draftsDetail')} />
            <StatCard
                icon={SendIcon}
                tone="success"
                label={t('quotations.stats.sent')}
                value={formatNumber(summary.sent)}
                detail={t('quotations.stats.sentDetail', { count: summary.sentThisMonth })}
            />
            <StatCard icon={EyeIcon} tone="violet" label={t('quotations.stats.opens')} value={formatNumber(summary.opens)} detail={t('quotations.stats.opensDetail')} />
        </section>
    );
}

/**
 * The header shared by the two quotation lists, with the buttons to manage
 * the types and to write a new quotation.
 */
export function QuotationsHeader({ count }) {
    const { t } = useTranslation();
    const can = useCan();
    const title = t('quotations.title');

    return (
        <>
            <Head title={title} />
            <PageHeader
                breadcrumbs={[{ label: title }]}
                title={title}
                count={count}
                description={t('quotations.description')}
                actions={
                    <>
                        {can('quotations.whatsapp') && (
                            <Button variant="outline" nativeButton={false} render={<Link href={route('quotation-whatsapp.edit')} />}>
                                <MessageCircleIcon data-icon="inline-start" className="text-emerald-600" />
                                {t('quotations.whatsapp.title')}
                            </Button>
                        )}
                        {can('quotations.types') && (
                            <Button variant="outline" nativeButton={false} render={<Link href={route('quotation-types.index')} />}>
                                <LayoutTemplateIcon data-icon="inline-start" />
                                {t('quotations.types.title')}
                            </Button>
                        )}
                        {can('quotations.create') && (
                            <Button nativeButton={false} render={<Link href={route('quotations.create')} />}>
                                <PlusIcon data-icon="inline-start" />
                                {t('quotations.new')}
                            </Button>
                        )}
                    </>
                }
            />
        </>
    );
}
