import FlashMessages from '@/Components/FlashMessages';
import ListPagination, { PER_PAGE_OPTIONS } from '@/Components/ListPagination';
import PageHeader from '@/Components/PageHeader';
import { ListEmpty } from '@/Components/RecordList';
import StatCard from '@/Components/StatCard';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Card, CardFooter } from '@/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useTranslation } from '@/hooks/use-translation';
import TicketRow from '@/Pages/Help/Partials/TicketRow';
import { Head, router } from '@inertiajs/react';
import { CircleCheckBigIcon, HeadsetIcon, InboxIcon, MessageSquareReplyIcon } from 'lucide-react';

const STATUSES = ['open', 'answered', 'resolved'];

/**
 * The EstateCamp team's inbox: every company's support tickets, those
 * waiting for an answer first.
 */
export default function SupportTickets({ tickets, counts, filters }) {
    const { t, formatNumber } = useTranslation();
    const title = t('help.inbox.title');

    const visit = (query) => router.get(route('admin.support-tickets.index'), query, { only: ['tickets', 'counts', 'filters'], preserveScroll: true, preserveState: true });
    const statusQuery = { ...(filters.status === 'all' ? {} : { status: filters.status }), perPage: filters.perPage };

    return (
        <DashboardLayout>
            <Head title={title} />
            <PageHeader
                breadcrumbs={[{ label: t('nav.platform') }, { label: title }]}
                title={title}
                count={counts.all}
                description={t('help.inbox.description')}
                actions={
                    <ToggleGroup
                        aria-label={t('help.inbox.filter')}
                        variant="outline"
                        spacing={0}
                        value={[filters.status]}
                        onValueChange={([status]) => status && visit({ ...(status === 'all' ? {} : { status }), perPage: filters.perPage })}
                    >
                        {['all', ...STATUSES].map((status) => (
                            <ToggleGroupItem key={status} value={status}>
                                {t(status === 'all' ? 'help.inbox.all' : `help.inbox.statuses.${status}`)}
                            </ToggleGroupItem>
                        ))}
                    </ToggleGroup>
                }
            />
            <FlashMessages />

            <section aria-label={title} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
                <StatCard icon={InboxIcon} tone="gold" label={t('help.inbox.statuses.open')} value={formatNumber(counts.open)} detail={t('help.inbox.openDetail')} />
                <StatCard icon={MessageSquareReplyIcon} label={t('help.inbox.statuses.answered')} value={formatNumber(counts.answered)} detail={t('help.inbox.answeredDetail')} />
                <StatCard icon={CircleCheckBigIcon} tone="success" label={t('help.inbox.statuses.resolved')} value={formatNumber(counts.resolved)} detail={t('help.inbox.resolvedDetail')} />
            </section>

            <Card className="gap-0 overflow-hidden py-0">
                {tickets.data.length === 0 ? (
                    <ListEmpty icon={HeadsetIcon} title={t('help.inbox.empty')} description={t('help.inbox.emptyHint')} />
                ) : (
                    <ul className="flex flex-col divide-y">
                        {tickets.data.map((ticket) => (
                            <TicketRow
                                key={ticket.id}
                                ticket={{ ...ticket, hasNews: false }}
                                href={route('admin.support-tickets.show', ticket.id)}
                                detail={[ticket.sender.name, ticket.company].filter(Boolean).join(' · ')}
                            />
                        ))}
                    </ul>
                )}

                {tickets.total > PER_PAGE_OPTIONS[0] && (
                    <CardFooter className="border-t py-3">
                        <ListPagination
                            paginator={tickets}
                            perPage={filters.perPage}
                            onPageChange={(page) => visit({ ...statusQuery, page })}
                            onPerPageChange={(perPage) => visit({ ...statusQuery, perPage })}
                        />
                    </CardFooter>
                )}
            </Card>
        </DashboardLayout>
    );
}
