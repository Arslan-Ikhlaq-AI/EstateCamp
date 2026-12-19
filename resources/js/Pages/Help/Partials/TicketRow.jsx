import { Badge } from '@/components/ui/badge';
import { useSentAt } from '@/hooks/use-sent-at';
import { useTranslation } from '@/hooks/use-translation';
import { TICKET_CATEGORIES, TICKET_STATUS_BADGES, TICKET_TONES } from '@/lib/help';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { ChevronRightIcon } from 'lucide-react';

/**
 * One support ticket in a list: what it is about, its number, when it last
 * moved and where it stands. `detail` names its sender in the team's inbox.
 */
export default function TicketRow({ ticket, href, detail }) {
    const { t } = useTranslation();
    const sentAt = useSentAt();
    const Icon = TICKET_CATEGORIES[ticket.category];

    return (
        <li>
            <Link href={href} className="flex items-center gap-3 px-4 py-3.5 transition-colors outline-none hover:bg-muted/50 focus-visible:bg-muted sm:gap-4 sm:px-5">
                <span
                    title={t(`help.tickets.categories.${ticket.category}`)}
                    className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', TICKET_TONES[ticket.category].wash, TICKET_TONES[ticket.category].ink)}
                >
                    <Icon className="size-5" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span dir="auto" className={cn('truncate text-[0.9375rem] rtl:text-right text-heading', ticket.hasNews ? 'font-bold' : 'font-semibold')}>
                        {ticket.subject}
                    </span>
                    {detail && (
                        <span dir="auto" className="truncate text-sm rtl:text-right">
                            {detail}
                        </span>
                    )}
                    <span className="truncate text-sm text-muted-foreground">
                        <span dir="ltr">{ticket.number}</span> · {sentAt(ticket.updatedAt)}
                    </span>
                </span>
                <Badge variant={TICKET_STATUS_BADGES[ticket.status]}>{t(ticket.hasNews ? 'help.tickets.newAnswer' : `help.tickets.statuses.${ticket.status}`)}</Badge>
                <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground max-sm:hidden rtl:-scale-x-100" />
            </Link>
        </li>
    );
}
