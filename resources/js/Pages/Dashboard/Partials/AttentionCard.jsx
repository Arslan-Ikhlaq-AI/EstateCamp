import NotificationItem from '@/Components/NotificationItem';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardAction,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { useTranslation } from '@/hooks/use-translation';
import { Link, usePage } from '@inertiajs/react';
import { BellRingIcon, ChevronDownIcon } from 'lucide-react';
import { useState } from 'react';
import TitleIcon from './TitleIcon';

// Items shown before "Show all".
const SHOWN = 8;

/**
 * What needs acting on now (expiring documents and leases, rooms out of
 * service), as a strip of links near the top of the dashboard: the first
 * eight, the rest one click away. Hidden when nothing needs attention; the
 * header's bell says so instead.
 */
export default function AttentionCard({ className }) {
    const { t, formatNumber } = useTranslation();
    const notifications = usePage().props.notifications ?? [];
    const [isExpanded, setIsExpanded] = useState(false);
    const shown = isExpanded ? notifications : notifications.slice(0, SHOWN);

    if (notifications.length === 0) {
        return null;
    }

    return (
        <Card className={className}>
            <CardHeader>
                <CardTitle className="flex items-center gap-2.5 text-[1.0625rem] font-extrabold tracking-[-0.02em] text-heading">
                    <TitleIcon icon={BellRingIcon} tone="amber" />
                    {t('dashboard.attention.title')}
                </CardTitle>
                <CardDescription className="ps-[2.875rem]">{t('dashboard.attention.description')}</CardDescription>
                <CardAction>
                    <Badge variant="warning" className="h-7 rounded-full bg-amber-500 px-3 text-[0.8125rem] font-bold text-white tabular-nums shadow-sm shadow-amber-500/30 dark:bg-amber-400 dark:text-amber-950">
                        {formatNumber(notifications.length)}
                    </Badge>
                </CardAction>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
                <ul className="grid gap-2 sm:grid-cols-2">
                    {shown.map((notification) => (
                        <li key={notification.id}>
                            <Link
                                href={notification.url}
                                className="block h-full rounded-xl bg-card px-3 py-2.5 shadow-[0_1px_2px_rgb(11_26_92/0.05)] ring-1 ring-slate-900/[0.07] outline-none transition-[background-color,box-shadow] duration-200 hover:bg-brand-mist/50 hover:shadow-[0_10px_24px_-14px_rgb(30_64_175/0.35)] hover:ring-brand-blue/25 focus-visible:ring-3 focus-visible:ring-ring/50 dark:hover:bg-white/5"
                            >
                                <NotificationItem notification={notification} />
                            </Link>
                        </li>
                    ))}
                </ul>
                {notifications.length > SHOWN && (
                    <Button variant="soft" size="sm" className="self-center rounded-full px-4" onClick={() => setIsExpanded(!isExpanded)} aria-expanded={isExpanded}>
                        {isExpanded ? t('dashboard.attention.showLess') : t('dashboard.attention.showAll', { count: notifications.length })}
                        <ChevronDownIcon data-icon="inline-end" className={isExpanded ? 'rotate-180' : undefined} />
                    </Button>
                )}
            </CardContent>
        </Card>
    );
}
