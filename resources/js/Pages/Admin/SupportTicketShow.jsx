import FlashMessages from '@/Components/FlashMessages';
import PageHeader from '@/Components/PageHeader';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useTranslation } from '@/hooks/use-translation';
import { TICKET_STATUS_BADGES } from '@/lib/help';
import TicketThread from '@/Pages/Help/Partials/TicketThread';
import { Head, router } from '@inertiajs/react';
import { CircleCheckBigIcon, RotateCcwIcon } from 'lucide-react';
import { useState } from 'react';

/**
 * One customer's ticket as the EstateCamp team sees it: who wrote and from
 * where, the whole conversation, and the box to answer.
 */
export default function SupportTicketShow({ ticket, maxFiles }) {
    const { t } = useTranslation();
    const [isSaving, setIsSaving] = useState(false);
    const isResolved = ticket.status === 'resolved';
    const facts = [
        ['sender', ticket.sender.name],
        ['email', ticket.sender.email],
        ['company', ticket.company],
        ['about', t(`help.tickets.categories.${ticket.category}`)],
        ['page', ticket.page],
    ].filter(([, value]) => value);

    const move = (status) =>
        router.patch(
            route('admin.support-tickets.update', ticket.id),
            { status },
            { preserveScroll: true, onStart: () => setIsSaving(true), onFinish: () => setIsSaving(false) },
        );

    return (
        <DashboardLayout>
            <Head title={`${ticket.number} · ${ticket.subject}`} />
            <PageHeader
                breadcrumbs={[{ label: t('nav.platform') }, { label: t('help.inbox.title'), href: route('admin.support-tickets.index') }, { label: ticket.number }]}
                title={ticket.subject}
                badge={<Badge variant={TICKET_STATUS_BADGES[ticket.status]}>{t(`help.inbox.statuses.${ticket.status}`)}</Badge>}
                actions={
                    <Button variant="outline" className="h-10 rounded-full px-5 font-semibold" disabled={isSaving} onClick={() => move(isResolved ? 'open' : 'resolved')}>
                        {isResolved ? <RotateCcwIcon data-icon="inline-start" /> : <CircleCheckBigIcon data-icon="inline-start" />}
                        {t(isResolved ? 'help.inbox.reopen' : 'help.inbox.resolve')}
                    </Button>
                }
            />
            <FlashMessages />

            <div className="grid items-start gap-6 xl:grid-cols-3">
                <div className="min-w-0 xl:col-span-2">
                    <TicketThread ticket={ticket} replyRoute="admin.support-tickets.reply" maxFiles={maxFiles} isTeam />
                </div>
                <Card className="gap-4 px-(--card-spacing) max-xl:order-first">
                    <h2 className="text-base font-bold text-heading">{t('help.inbox.from')}</h2>
                    <dl className="grid gap-3 text-[0.9375rem] sm:grid-cols-2 xl:grid-cols-1">
                        {facts.map(([key, value]) => (
                            <div key={key} className="flex min-w-0 flex-col">
                                <dt className="text-sm text-muted-foreground">{t(`help.inbox.facts.${key}`)}</dt>
                                <dd dir="auto" className="font-semibold break-words">
                                    {key === 'email' ? (
                                        <a href={`mailto:${value}`} className="hover:text-brand-ink hover:underline">
                                            {value}
                                        </a>
                                    ) : (
                                        value
                                    )}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </Card>
            </div>
        </DashboardLayout>
    );
}
