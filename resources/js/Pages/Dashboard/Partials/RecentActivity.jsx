import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { ActivityIcon, FileSignatureIcon, HandCoinsIcon, ReceiptTextIcon } from 'lucide-react';
import { useState } from 'react';
import TitleIcon from './TitleIcon';

const FILTERS = {
    all: () => true,
    money: (event) => event.type === 'payment' || event.type === 'invoice',
    contracts: (event) => event.type === 'contract',
};

const TONES = {
    success: 'bg-emerald-50 text-emerald-600 ring-emerald-500/20 dark:bg-emerald-400/10 dark:text-emerald-300',
    gold: 'bg-amber-50 text-amber-600 ring-amber-500/20 dark:bg-amber-400/10 dark:text-amber-300',
    danger: 'bg-red-50 text-red-600 ring-red-500/20 dark:bg-red-400/10 dark:text-red-300',
    brand: 'bg-sky-50 text-sky-600 ring-sky-500/20 dark:bg-brand-cyan/10 dark:text-brand-cyan',
    navy: 'bg-blue-50 text-brand-royal ring-brand-blue/15 dark:bg-primary/15 dark:text-blue-200',
    muted: 'bg-muted text-muted-foreground ring-border',
};

/** The amount in the event's colour: money in green, waiting amber, bounced red. */
const AMOUNT_TONES = {
    success: 'text-emerald-700 dark:text-emerald-300',
    gold: 'text-amber-700 dark:text-amber-300',
    danger: 'text-red-600 dark:text-red-300',
};

/**
 * Words, icon and colour for one event from the server.
 */
function describe(event, t) {
    switch (event.type) {
        case 'payment':
            if (event.status === 'bounced') {
                return { icon: HandCoinsIcon, tone: 'danger', title: t('dashboard.activity.paymentBounced', { subject: event.subject }) };
            }

            return event.status === 'pending'
                ? { icon: HandCoinsIcon, tone: 'gold', title: t('dashboard.activity.paymentPending', { subject: event.subject }) }
                : { icon: HandCoinsIcon, tone: 'success', title: t('dashboard.activity.payment', { subject: event.subject }) };
        case 'invoice':
            return { icon: ReceiptTextIcon, tone: 'brand', title: t('dashboard.activity.invoice', { subject: event.subject }) };
        default:
            return { icon: FileSignatureIcon, tone: 'navy', title: t('dashboard.activity.contract', { subject: event.subject }) };
    }
}

/**
 * The latest payments, invoices and contracts as a timeline, narrowed with the filter above it. Each event opens its record.
 */
export default function RecentActivity({ activity, currency, className }) {
    const { t, locale, formatMoney, formatDate } = useTranslation();
    const [filter, setFilter] = useState('all');
    const relative = new Intl.RelativeTimeFormat(LOCALES[locale].intl, { numeric: 'auto' });
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const when = (day) => {
        const days = Math.round((new Date(`${day}T00:00:00`) - today) / 86_400_000);

        return days > -7 ? relative.format(days, 'day') : formatDate(day);
    };

    const events = activity.filter(FILTERS[filter]);

    return (
        <Card className={className}>
            <CardHeader>
                <CardTitle className="flex items-center gap-2.5 text-[1.0625rem] font-extrabold tracking-[-0.02em] text-heading">
                    <TitleIcon icon={ActivityIcon} tone="emerald" />
                    {t('dashboard.activity.title')}
                </CardTitle>
                <CardDescription className="ps-[2.875rem]">{t('dashboard.activity.description')}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
                <ToggleGroup
                    aria-label={t('dashboard.activity.filterLabel')}
                    variant="outline"
                    size="sm"
                    spacing={0}
                    value={[filter]}
                    onValueChange={([value]) => value && setFilter(value)}
                    className="w-full rounded-full bg-blue-50/70 p-1 ring-1 ring-brand-blue/10 dark:bg-white/5 dark:ring-white/10"
                >
                    {Object.keys(FILTERS).map((key) => (
                        <ToggleGroupItem
                            key={key}
                            value={key}
                            className="h-8 flex-1 rounded-full border-0 font-medium text-slate-600 transition-[background-color,color,box-shadow] hover:bg-white/70 hover:text-brand-royal aria-pressed:bg-brand-royal aria-pressed:font-semibold aria-pressed:text-white aria-pressed:shadow-md aria-pressed:shadow-brand-royal/25 aria-pressed:hover:bg-brand-royal dark:text-muted-foreground dark:aria-pressed:bg-brand-cyan dark:aria-pressed:text-brand-navy"
                        >
                            {t(`dashboard.activity.filters.${key}`)}
                        </ToggleGroupItem>
                    ))}
                </ToggleGroup>

                {events.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">{t('dashboard.activity.empty')}</p>
                ) : (
                    <ol className="relative flex flex-col">
                        {events.map((event, index) => {
                            const { icon: Icon, tone, title } = describe(event, t);
                            const detail = event.reference;

                            return (
                                <li key={event.id} className="relative motion-safe:animate-enter" style={{ animationDelay: `${index * 40}ms` }}>
                                    {index < events.length - 1 && (
                                        <span aria-hidden="true" className="absolute start-[1.1875rem] top-11 bottom-0 w-px bg-border" />
                                    )}
                                    <Link
                                        href={event.url}
                                        className="group/event flex gap-3 rounded-xl p-1.5 pb-4 outline-none transition-colors hover:bg-brand-mist/70 focus-visible:ring-3 focus-visible:ring-ring/50 dark:hover:bg-white/5"
                                    >
                                        <span className={cn('relative flex size-9 shrink-0 items-center justify-center rounded-full ring-1 outline-4 outline-card', TONES[tone])}>
                                            <Icon className="size-4" />
                                        </span>
                                        <span className="flex min-w-0 flex-1 flex-col gap-1 pt-0.5">
                                            <span className="text-sm leading-snug font-semibold text-heading group-hover/event:text-brand-royal dark:group-hover/event:text-brand-cyan" dir="auto">{title}</span>
                                            <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                                                <span className="flex min-w-0 items-center gap-1.5">
                                                    {detail && <span dir="auto" className="truncate">{detail}</span>}
                                                    {detail && <span aria-hidden="true">·</span>}
                                                    <span className="shrink-0">{when(event.date)}</span>
                                                </span>
                                                {event.amount !== null && (
                                                    <span className={cn('shrink-0 text-[0.8125rem] font-bold tabular-nums', AMOUNT_TONES[tone] ?? 'text-heading')}>{formatMoney(event.amount, currency)}</span>
                                                )}
                                            </span>
                                        </span>
                                    </Link>
                                </li>
                            );
                        })}
                    </ol>
                )}
            </CardContent>
        </Card>
    );
}
