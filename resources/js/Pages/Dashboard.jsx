import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import {
    Empty,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from '@/components/ui/empty';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, Link, usePage } from '@inertiajs/react';
import { BellRingIcon, Building2Icon, FileSignatureIcon, PercentIcon, ReceiptIcon } from 'lucide-react';
import AttentionCard from './Dashboard/Partials/AttentionCard';
import ChequesOverview from './Dashboard/Partials/ChequesOverview';
import KpiCards from './Dashboard/Partials/KpiCards';
import RecentActivity from './Dashboard/Partials/RecentActivity';
import ScoutCard from './Dashboard/Partials/ScoutCard';
import TopDebtors from './Dashboard/Partials/TopDebtors';
import VisitAlerts from './Dashboard/Partials/VisitAlerts';

function greetingKey(hour) {
    if (hour < 12) {
        return 'dashboard.greeting.morning';
    }

    return hour < 17 ? 'dashboard.greeting.afternoon' : 'dashboard.greeting.evening';
}

/**
 * The top of the dashboard, plain on the page: today's date, the greeting,
 * the portfolio in one line and the two most common next steps, for those
 * who may take them: recording a payment and starting a contract.
 */
function Greeting({ company, summary }) {
    const { t, formatLongDate, formatPercent } = useTranslation();
    const can = useCan();
    const { auth, notifications = [] } = usePage().props;
    const now = new Date();
    const firstName = auth.user.name.split(/\s+/)[0];
    const occupancy = summary.roomOccupancy;

    // The first name is set apart; a placeholder marks where it goes in each language.
    const [before, after] = t(greetingKey(now.getHours()), { name: '\u0000' }).split('\u0000');

    const facts = [
        {
            icon: Building2Icon,
            text: t('dashboard.portfolio', {
                properties: t('dashboard.properties', { count: summary.properties }),
                rooms: t('common.rooms', { count: summary.rooms }),
            }),
        },
        occupancy.occupancyRate !== null && { icon: PercentIcon, text: `${t('dashboard.kpi.occupancy')} ${formatPercent(occupancy.occupancyRate)}` },
        notifications.length > 0 && { icon: BellRingIcon, text: t('header.notificationsCount', { count: notifications.length }), isAlert: true },
    ].filter(Boolean);

    return (
        <section className="flex flex-col gap-5 border-b border-slate-200/80 pb-6 lg:flex-row lg:items-end lg:justify-between dark:border-border">
            <div className="flex min-w-0 flex-col gap-1.5">
                <p className="text-xs font-semibold tracking-[0.16em] text-muted-foreground uppercase">{formatLongDate(now)}</p>
                <h1 className="font-display text-[1.625rem] leading-tight font-extrabold tracking-[-0.03em] text-heading sm:text-[1.875rem]">
                    {before}
                    <span className="font-serif text-[1.1em] font-normal tracking-normal text-brand-royal italic dark:text-brand-cyan">{firstName}</span>
                    {after}
                </h1>
                <p className="text-[0.9375rem] text-muted-foreground">{t('dashboard.subtitle', { company: company.name })}</p>

                <ul className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[0.875rem] text-slate-600 dark:text-muted-foreground">
                    {facts.map(({ icon: Icon, text, isAlert }) => (
                        <li key={text} className={cn('flex items-center gap-1.5', isAlert && 'font-medium text-amber-700 dark:text-amber-400')}>
                            <Icon className={cn('size-4', isAlert ? 'text-amber-500' : 'text-brand-blue/70 dark:text-brand-cyan/80')} />
                            {text}
                        </li>
                    ))}
                </ul>
            </div>

            <div className="flex flex-wrap items-center gap-2">
                {can('payments_received.create') && (
                    <Button variant="outline" nativeButton={false} className="h-9 rounded-full px-4" render={<Link href={route('payments.create')} />}>
                        <ReceiptIcon data-icon="inline-start" className="text-brand-blue" />
                        {t('leasing.payments.add')}
                    </Button>
                )}
                {can('contracts.create') && (
                    <Button nativeButton={false} className="h-9 rounded-full px-4 font-semibold" render={<Link href={route('contracts.create')} />}>
                        <FileSignatureIcon data-icon="inline-start" />
                        {t('leasing.contracts.add')}
                    </Button>
                )}
            </div>
        </section>
    );
}

function NoCompany() {
    const { t } = useTranslation();

    return (
        <Empty className="border bg-card py-16 shadow-(--card-shadow)">
            <EmptyHeader>
                <EmptyMedia variant="icon">
                    <Building2Icon />
                </EmptyMedia>
                <EmptyTitle>{t('dashboard.noCompany.title')}</EmptyTitle>
                <EmptyDescription>{t('dashboard.noCompany.description')}</EmptyDescription>
            </EmptyHeader>
        </Empty>
    );
}

export default function Dashboard({ company, summary, finance, cheques, visitAlerts, activity }) {
    const { t } = useTranslation();

    return (
        <DashboardLayout>
            <Head title={t('dashboard.title')} />

            {company === null ? (
                <NoCompany />
            ) : (
                <div className="contents [&_[data-slot=card]]:rounded-2xl [&_[data-slot=card]]:shadow-(--elevated-shadow) [&_[data-slot=card]:not([role=alert])]:ring-slate-900/[0.06] [&_[data-slot=card]]:lg:[--card-spacing:--spacing(5)] [&_a:hover>[data-slot=card]]:shadow-(--elevated-shadow-hover) [&_a:hover>[data-slot=card]]:ring-brand-blue/25 [&_[data-slot=card]]:transition-shadow [&_[data-slot=card]]:duration-300">
                    <Greeting company={company} summary={summary} />

                    <VisitAlerts visits={visitAlerts} />

                    <KpiCards summary={summary} finance={finance} currency={company.currency} />

                    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_25rem]">
                        <div className="flex min-w-0 flex-col gap-6">
                            <AttentionCard />

                            {cheques && <ChequesOverview cheques={cheques} currency={company.currency} />}

                        </div>

                        <aside aria-label={t('dashboard.activity.title')} className="grid gap-6 md:grid-cols-2 xl:grid-cols-1">
                            <ScoutCard company={company} />
                            <RecentActivity activity={activity} currency={company.currency} />
                            {finance && <TopDebtors debtors={finance.topDebtors} currency={company.currency} />}
                        </aside>
                    </div>
                </div>
            )}
        </DashboardLayout>
    );
}
