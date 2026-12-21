import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { useCanOpen } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { Link, usePage } from '@inertiajs/react';
import { BellRingIcon, Building2Icon, HandCoinsIcon, LayoutGridIcon, PercentIcon, WalletCardsIcon } from 'lucide-react';
import AskScout from './AskScout';

function greetingKey(hour) {
    if (hour < 12) {
        return 'dashboard.greeting.morning';
    }

    return hour < 17 ? 'dashboard.greeting.afternoon' : 'dashboard.greeting.evening';
}

/**
 * The pages opened most from the dashboard, named as in the side menu, and
 * the all payments report, each with its icon in a colour of its own.
 */
const SHORTCUTS = [
    { title: 'nav.allProperties', icon: Building2Icon, routeName: 'properties.index', permission: 'properties.view', tone: 'text-brand-royal dark:text-brand-cyan' },
    { title: 'nav.allCheques', icon: WalletCardsIcon, routeName: 'cheques.index', permission: 'cheques.view', tone: 'text-violet-600 dark:text-violet-300' },
    {
        title: 'nav.overallPayments',
        icon: LayoutGridIcon,
        routeName: 'property-payments.overall',
        permission: 'property_payments.view',
        tone: 'text-emerald-600 dark:text-emerald-300',
    },
    { title: 'dashboard.paymentsReport', icon: HandCoinsIcon, routeName: 'reports.payments', permission: 'report_payments.view', tone: 'text-amber-600 dark:text-amber-300' },
];

/** A fact's icon on a small tile in its colour. */
function FactIcon({ icon: Icon, className }) {
    return (
        <span aria-hidden="true" className={cn('flex size-6 shrink-0 items-center justify-center rounded-md', className)}>
            <Icon className="size-3.5" />
        </span>
    );
}

/**
 * The top of the dashboard, plain on the page: today's date, the greeting
 * and the portfolio in a few words; beside them the box to ask ECScout, the
 * AI assistant, for those who have it, exactly as long as the row of
 * shortcuts under it. Anything in `children` goes under the portfolio.
 */
export default function Greeting({ summary, attentionCount, children }) {
    const { t, formatLongDate, formatPercent } = useTranslation();
    const can = useCan();
    const canOpenLink = useCanOpen();
    const { auth } = usePage().props;
    const shortcuts = SHORTCUTS.filter(canOpenLink);
    const now = new Date();
    const firstName = auth.user.name.split(/\s+/)[0];
    const occupancy = summary.unitOccupancy;

    // The first name is set apart; a placeholder marks where it goes in each language.
    const [before, after] = t(greetingKey(now.getHours()), { name: '\u0000' }).split('\u0000');

    return (
        <section className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between xl:gap-8">
            <div className="flex min-w-0 flex-col gap-1.5">
                <p className="text-xs font-bold tracking-[0.14em] text-brand-blue uppercase rtl:tracking-normal dark:text-brand-cyan">{formatLongDate(now)}</p>
                <h1 className="font-display text-[1.75rem] leading-tight font-extrabold tracking-[-0.03em] text-heading sm:text-[2rem]">
                    {before}
                    <span className="bg-linear-to-r from-brand-royal to-violet-600 bg-clip-text pe-1 font-serif text-[1.12em] font-normal tracking-normal text-transparent italic rtl:bg-linear-to-l dark:from-brand-cyan dark:to-[#a5dcf2]">
                        {firstName}
                    </span>
                    {after}
                </h1>

                <ul className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-[0.875rem] font-semibold lg:max-2xl:gap-x-3 lg:max-2xl:text-[0.8125rem] text-slate-700 dark:text-slate-300">
                    <li className="flex items-center gap-2">
                        <FactIcon icon={Building2Icon} className="bg-brand-royal text-white dark:bg-brand-cyan dark:text-brand-navy" />
                        {t('dashboard.portfolio', {
                            properties: t('dashboard.properties', { count: summary.properties }),
                            rooms: t('common.rooms', { count: summary.rooms }),
                        })}
                    </li>
                    {occupancy.occupancyRate !== null && (
                        <li className="flex items-center gap-2">
                            <FactIcon icon={PercentIcon} className="bg-emerald-600 text-white" />
                            {t('dashboard.kpi.occupancy')} {formatPercent(occupancy.occupancyRate)}
                        </li>
                    )}
                    {attentionCount > 0 && (
                        <li>
                            <a
                                href="#attention"
                                className="flex items-center gap-2 rounded-md text-amber-800 underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 dark:text-amber-300"
                            >
                                <FactIcon icon={BellRingIcon} className="bg-amber-400 text-amber-950" />
                                {t('header.notificationsCount', { count: attentionCount })}
                            </a>
                        </li>
                    )}
                </ul>
                {children}
            </div>

            <div className="flex min-w-0 flex-col gap-5 sm:w-fit xl:shrink-0">
                {/* Adds nothing to the width itself, so the shortcuts decide it. */}
                {can('assistant.view') && <AskScout className={shortcuts.length > 1 ? 'sm:w-0 sm:min-w-full' : 'sm:w-96'} />}

                {shortcuts.length > 0 && (
                    <nav aria-label={t('dashboard.shortcuts')} className="flex flex-wrap items-center gap-2">
                        {shortcuts.map(({ title, icon: Icon, routeName, tone }) => (
                            <Link
                                key={routeName}
                                href={route(routeName)}
                                className="flex h-9 items-center gap-1.5 rounded-full bg-card px-3 text-[0.8125rem] font-semibold whitespace-nowrap text-heading shadow-[0_1px_2px_rgb(11_26_92/0.06)] ring-1 ring-slate-900/[0.08] transition-[background-color,box-shadow] outline-none hover:bg-blue-50 hover:ring-brand-blue/35 focus-visible:ring-3 focus-visible:ring-ring/50 dark:ring-border dark:hover:bg-white/5"
                            >
                                <Icon aria-hidden="true" className={cn('size-4', tone)} />
                                {t(title)}
                            </Link>
                        ))}
                    </nav>
                )}
            </div>
        </section>
    );
}
