import FlashMessages from '@/Components/FlashMessages';
import ListPagination, { PER_PAGE_OPTIONS } from '@/Components/ListPagination';
import PageHeader from '@/Components/PageHeader';
import { ListEmpty } from '@/Components/RecordList';
import StatCard from '@/Components/StatCard';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Badge } from '@/components/ui/badge';
import { Card, CardFooter } from '@/components/ui/card';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, router } from '@inertiajs/react';
import { BedDoubleIcon, CircleCheckBigIcon, InboxIcon, MailIcon, MessageSquareTextIcon, PhoneCallIcon, PhoneIcon, PresentationIcon } from 'lucide-react';
import { useState } from 'react';

const STATUSES = ['new', 'contacted', 'closed'];
const STATUS_BADGES = { new: 'info', contacted: 'warning', closed: 'secondary' };

/**
 * Where a request stands, changed on the spot and saved as soon as it moves.
 */
function StatusSelect({ request }) {
    const { t } = useTranslation();
    const [isSaving, setIsSaving] = useState(false);
    const items = STATUSES.map((status) => ({ value: status, label: t(`demoRequests.statuses.${status}`) }));

    const move = (status) =>
        router.patch(
            route('admin.demo-requests.update', request.id),
            { status },
            {
                preserveScroll: true,
                onStart: () => setIsSaving(true),
                onFinish: () => setIsSaving(false),
            },
        );

    return (
        <Select items={items} value={request.status} onValueChange={(status) => status !== request.status && move(status)} disabled={isSaving}>
            <SelectTrigger size="sm" className="w-full sm:w-32" aria-label={t('demoRequests.changeStatus', { name: request.name })}>
                <SelectValue />
            </SelectTrigger>
            <SelectContent>
                <SelectGroup>
                    {items.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                            {item.label}
                        </SelectItem>
                    ))}
                </SelectGroup>
            </SelectContent>
        </Select>
    );
}

/**
 * One request: who asked, for which company, how to reach them, what they
 * wrote, and where it stands.
 */
function RequestRow({ request }) {
    const { t, formatDate } = useTranslation();

    return (
        <li className="flex flex-col gap-4 px-4 py-4 sm:px-5 lg:flex-row lg:items-start lg:gap-6 lg:px-6">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span dir="auto" className="text-sm font-semibold">
                        {request.name}
                    </span>
                    <span dir="auto" className="text-sm text-muted-foreground">
                        {request.company}
                    </span>
                    <Badge variant={STATUS_BADGES[request.status]}>{t(`demoRequests.statuses.${request.status}`)}</Badge>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[0.8125rem] text-muted-foreground">
                    <a href={`mailto:${request.email}`} aria-label={t('demoRequests.email', { name: request.name })} className="flex items-center gap-1.5 hover:text-brand-ink">
                        <MailIcon className="size-4" />
                        <span dir="ltr">{request.email}</span>
                    </a>
                    <a href={`tel:${request.phone.replace(/[^0-9+]/g, '')}`} aria-label={t('demoRequests.call', { name: request.name })} className="flex items-center gap-1.5 hover:text-brand-ink">
                        <PhoneIcon className="size-4" />
                        <span dir="ltr" className="tabular-nums">
                            {request.phone}
                        </span>
                    </a>
                    <span className="flex items-center gap-1.5">
                        <BedDoubleIcon className="size-4" />
                        {t(`demoRequests.rooms.${request.rooms}`)}
                    </span>
                </div>

                <p dir="auto" className={cn('flex items-start gap-1.5 text-sm text-pretty whitespace-pre-line', !request.message && 'text-muted-foreground italic')}>
                    <MessageSquareTextIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    {request.message || t('demoRequests.noMessage')}
                </p>
            </div>

            <div className="flex flex-col gap-2 lg:w-40 lg:items-end">
                <StatusSelect request={request} />
                <span className="text-xs text-muted-foreground tabular-nums">{t('demoRequests.received', { date: formatDate(request.received_on) })}</span>
                {request.contacted_on && <span className="text-xs text-muted-foreground tabular-nums">{t('demoRequests.contactedOn', { date: formatDate(request.contacted_on) })}</span>}
            </div>
        </li>
    );
}

/**
 * Everyone who asked for a demo on the EstateCamp website, newest first,
 * with how many wait for a reply. Each request is moved from new, to
 * contacted, to closed as the team follows it up.
 */
export default function DemoRequests({ requests, counts, filters }) {
    const { t, formatNumber } = useTranslation();
    const title = t('demoRequests.title');

    const visit = (query) =>
        router.get(route('admin.demo-requests.index'), query, {
            only: ['requests', 'counts', 'filters'],
            preserveScroll: true,
            preserveState: true,
        });
    const statusQuery = { ...(filters.status === 'all' ? {} : { status: filters.status }), perPage: filters.perPage };

    return (
        <DashboardLayout>
            <Head title={title} />

            <PageHeader
                breadcrumbs={[{ label: t('nav.platform') }, { label: title }]}
                title={title}
                count={counts.all}
                description={t('demoRequests.description')}
                actions={
                    <ToggleGroup
                        aria-label={t('demoRequests.filter')}
                        variant="outline"
                        spacing={0}
                        value={[filters.status]}
                        onValueChange={([status]) => status && visit({ ...(status === 'all' ? {} : { status }), perPage: filters.perPage })}
                    >
                        {['all', ...STATUSES].map((status) => (
                            <ToggleGroupItem key={status} value={status}>
                                {status === 'all' ? t('demoRequests.all') : t(`demoRequests.statuses.${status}`)}
                            </ToggleGroupItem>
                        ))}
                    </ToggleGroup>
                }
            />

            <FlashMessages />

            <section aria-label={title} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
                <StatCard icon={InboxIcon} tone="gold" label={t('demoRequests.stats.new')} value={formatNumber(counts.new)} detail={t('demoRequests.stats.newDetail')} />
                <StatCard icon={PhoneCallIcon} label={t('demoRequests.stats.contacted')} value={formatNumber(counts.contacted)} detail={t('demoRequests.stats.contactedDetail')} />
                <StatCard icon={CircleCheckBigIcon} tone="success" label={t('demoRequests.stats.closed')} value={formatNumber(counts.closed)} detail={t('demoRequests.stats.closedDetail')} />
            </section>

            <Card className="gap-0 overflow-hidden py-0">
                {requests.data.length === 0 ? (
                    <ListEmpty
                        icon={PresentationIcon}
                        title={t(filters.status === 'all' ? 'demoRequests.empty.title' : 'demoRequests.emptyFiltered.title')}
                        description={t(filters.status === 'all' ? 'demoRequests.empty.description' : 'demoRequests.emptyFiltered.description')}
                    />
                ) : (
                    <ul className="flex flex-col divide-y">
                        {requests.data.map((request) => (
                            <RequestRow key={request.id} request={request} />
                        ))}
                    </ul>
                )}

                {requests.total > PER_PAGE_OPTIONS[0] && (
                    <CardFooter className="border-t py-3">
                        <ListPagination
                            paginator={requests}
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
