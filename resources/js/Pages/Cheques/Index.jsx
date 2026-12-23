import ChequeSchedule from '@/Components/ChequeSchedule';
import FlashMessages from '@/Components/FlashMessages';
import { CHEQUE_STAGE_ICONS } from '@/Components/LeasingBadges';
import PageHeader from '@/Components/PageHeader';
import { usePeriodLabel } from '@/Components/PeriodFilter';
import RecordList, { ListEmpty, NoCompany } from '@/Components/RecordList';
import StatCard from '@/Components/StatCard';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, Link } from '@inertiajs/react';
import {
    ArrowDownLeftIcon,
    ArrowUpRightIcon,
    BanknoteIcon,
    Building2Icon,
    CalendarClockIcon,
    CalendarRangeIcon,
    CircleAlertIcon,
    ClockIcon,
    LandmarkIcon,
    ShieldCheckIcon,
    Undo2Icon,
    UserIcon,
    WalletCardsIcon,
} from 'lucide-react';

const DUE_ICONS = { overdue: CircleAlertIcon, this_week: CalendarClockIcon, next_30_days: CalendarRangeIcon };
const PURPOSE_ICONS = { rent: BanknoteIcon, security_deposit: ShieldCheckIcon };

/**
 * All cheques, those from clients, or those to landlords.
 */
function DirectionTabs({ direction }) {
    const { t } = useTranslation();
    const tabs = [
        { value: null, label: t('leasing.cheques.tabs.all'), icon: WalletCardsIcon },
        { value: 'received', label: t('leasing.cheques.tabs.received'), icon: ArrowDownLeftIcon },
        { value: 'issued', label: t('leasing.cheques.tabs.issued'), icon: ArrowUpRightIcon },
    ];

    return (
        <nav aria-label={t('leasing.cheques.title')} className="flex w-fit flex-wrap gap-1 rounded-2xl bg-muted/70 p-1 ring-1 ring-foreground/[0.06]">
            {tabs.map((tab) => {
                const isActive = direction === tab.value;

                return (
                    <Link
                        key={tab.label}
                        href={route('cheques.index', tab.value ? { direction: [tab.value] } : {})}
                        aria-current={isActive ? 'page' : undefined}
                        className={cn(
                            'flex h-9 items-center gap-2 rounded-xl px-3.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                            isActive && 'bg-card text-foreground shadow-(--card-shadow) ring-1 ring-foreground/[0.06]',
                        )}
                    >
                        <tab.icon className={cn('size-4', isActive && 'text-brand-cyan')} />
                        {tab.label}
                    </Link>
                );
            })}
        </nav>
    );
}

/**
 * The money in and out on the cheques dated in the chosen period.
 */
function PeriodTotals({ totals, period, currency }) {
    const { t, formatMoney } = useTranslation();
    const { full } = usePeriodLabel();

    return (
        <dl className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl bg-muted/50 px-3.5 py-2.5 text-sm">
            <dt className="sr-only">{full(period)}</dt>
            {[
                { key: 'received', icon: ArrowDownLeftIcon, className: 'text-success' },
                { key: 'issued', icon: ArrowUpRightIcon, className: 'text-gold-ink' },
            ].map(({ key, icon: Icon, className }) => (
                <dd key={key} className="flex items-center gap-2">
                    <Icon className={cn('size-4', className)} />
                    <span className="text-muted-foreground">{t(`finance.cheques.periodTotals.${key}`, { count: totals[key].count })}</span>
                    <span className="font-semibold tabular-nums">{formatMoney(totals[key].amount, currency)}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">{t('finance.cheques.periodTotals.cleared', { amount: formatMoney(totals[key].cleared, currency) })}</span>
                </dd>
            ))}
        </dl>
    );
}

export default function Index({ company, filters, period, facets, summary, periodTotals, statuses, banks, cheques }) {
    const { t, formatCurrency } = useTranslation();
    const title = t('leasing.cheques.title');
    const direction = filters?.direction?.length === 1 ? filters.direction[0] : null;

    return (
        <DashboardLayout>
            <Head title={title} />

            <PageHeader breadcrumbs={[{ label: t('nav.payments') }, { label: title }]} title={title} count={cheques?.total} description={t('leasing.cheques.description')} />

            <FlashMessages errorKeys={['action', 'cheque_number', 'date', 'invoice']} />

            {company === null ? (
                <NoCompany icon={WalletCardsIcon} />
            ) : (
                <>
                    <DirectionTabs direction={direction} />

                    <section aria-label={t('leasing.cheques.stats.label')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                        <StatCard
                            icon={CircleAlertIcon}
                            tone={summary.overdue.count > 0 ? 'warning' : 'success'}
                            label={t('leasing.cheques.stats.overdue')}
                            value={formatCurrency(summary.overdue.amount, company.currency)}
                            detail={t('leasing.cheques.stats.overdueDetail', { count: summary.overdue.count })}
                            href={route('cheques.index', { direction: ['received'], status: ['pending'], due: ['overdue'] })}
                        />
                        <StatCard
                            icon={ClockIcon}
                            label={t('leasing.cheques.stats.upcoming')}
                            value={formatCurrency(summary.upcoming.amount, company.currency)}
                            detail={t('leasing.cheques.stats.upcomingDetail', { count: summary.upcoming.count })}
                            href={route('cheques.index', { direction: ['received'], status: ['pending'], due: ['next_30_days'] })}
                        />
                        <StatCard
                            icon={ArrowUpRightIcon}
                            tone="gold"
                            label={t('leasing.cheques.stats.dueToPay')}
                            value={formatCurrency(summary.dueToPay.amount, company.currency)}
                            detail={t('leasing.cheques.stats.dueToPayDetail', { count: summary.dueToPay.count })}
                            href={route('cheques.index', { direction: ['issued'], due: ['next_30_days'] })}
                        />
                        <StatCard
                            icon={Undo2Icon}
                            tone={summary.bounced.count > 0 ? 'warning' : 'success'}
                            label={t('leasing.cheques.stats.bounced')}
                            value={formatCurrency(summary.bounced.amount, company.currency)}
                            detail={summary.bounced.count > 0 ? t('leasing.cheques.stats.bouncedDetail', { count: summary.bounced.count }) : t('leasing.cheques.stats.bouncedNone')}
                            href={route('cheques.index', { status: ['bounced'] })}
                        />
                    </section>

                    <RecordList
                        routeName="cheques.index"
                        filters={filters}
                        facets={{
                            status: facets.status.map((option) => ({
                                ...option,
                                // Named as on a property's payments page: a client's cheque not yet in hand is "Not collected".
                                label: t(`leasing.cheques.status.${option.value === 'pending' ? `pending_${direction ?? 'received'}` : option.value}`),
                                icon: CHEQUE_STAGE_ICONS[option.value],
                            })),
                            due: facets.due.map((option) => ({ ...option, label: t(`leasing.cheques.due.${option.value}`), icon: DUE_ICONS[option.value] })),
                            purpose: facets.purpose.map((option) => ({ ...option, label: t(`leasing.cheques.purposes.${option.value}`), icon: PURPOSE_ICONS[option.value] })),
                            party: facets.party.map((option) => ({ ...option, icon: option.value.startsWith('landlord:') ? LandmarkIcon : UserIcon })),
                            property: facets.property.map((option) => ({ ...option, icon: Building2Icon })),
                        }}
                        labels={{
                            status: t('leasing.cheques.filters.status'),
                            due: t('leasing.cheques.filters.due'),
                            purpose: t('leasing.cheques.filters.purpose'),
                            party: t('finance.cheques.party'),
                            property: t('leasing.cheques.filters.property'),
                        }}
                        only={['cheques', 'facets', 'summary', 'periodTotals']}
                        period={period}
                        summary={periodTotals && <PeriodTotals totals={periodTotals} period={period} currency={company.currency} />}
                        paginator={cheques}
                        searchLabel={t('leasing.cheques.searchLabel')}
                        searchPlaceholder={t('leasing.cheques.searchPlaceholder')}
                        empty={<ListEmpty icon={WalletCardsIcon} title={t('leasing.cheques.empty.title')} description={t('leasing.cheques.empty.description')} />}
                    >
                        <ChequeSchedule cheques={cheques.data} currency={company.currency} statuses={statuses} banks={banks} showParty selectable quickSettle variant="sheet" />
                    </RecordList>
                </>
            )}
        </DashboardLayout>
    );
}
