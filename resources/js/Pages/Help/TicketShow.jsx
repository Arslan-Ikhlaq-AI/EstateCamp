import FlashMessages from '@/Components/FlashMessages';
import PageHeader from '@/Components/PageHeader';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useTranslation } from '@/hooks/use-translation';
import { TICKET_STATUS_BADGES } from '@/lib/help';
import TicketThread from '@/Pages/Help/Partials/TicketThread';
import { Head, router } from '@inertiajs/react';
import { CircleCheckBigIcon } from 'lucide-react';
import { useState } from 'react';

/**
 * One of the user's tickets: what they wrote, the team's answers and a box
 * to write back, or a button to close it once the problem is solved.
 */
export default function TicketShow({ ticket, maxFiles }) {
    const { t } = useTranslation();
    const [isClosing, setIsClosing] = useState(false);

    const close = () =>
        router.post(route('support.resolve', ticket.id), {}, { preserveScroll: true, onStart: () => setIsClosing(true), onFinish: () => setIsClosing(false) });

    return (
        <DashboardLayout>
            <Head title={`${ticket.number} · ${ticket.subject}`} />
            <PageHeader
                breadcrumbs={[{ label: t('help.title'), href: route('help') }, { label: ticket.number }]}
                title={ticket.subject}
                badge={<Badge variant={TICKET_STATUS_BADGES[ticket.status]}>{t(`help.tickets.statuses.${ticket.status}`)}</Badge>}
                description={t(`help.tickets.statusHints.${ticket.status}`)}
                actions={
                    ticket.status !== 'resolved' && (
                        <Button variant="outline" className="h-10 rounded-full px-5 font-semibold" disabled={isClosing} onClick={close}>
                            <CircleCheckBigIcon data-icon="inline-start" />
                            {t('help.tickets.resolve')}
                        </Button>
                    )
                }
            />
            <FlashMessages />
            <TicketThread ticket={ticket} replyRoute="support.reply" maxFiles={maxFiles} />
        </DashboardLayout>
    );
}
