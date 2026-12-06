import { amcNavTitle, ContractStateBadge, SERVICE_ICONS, VISIT_STATUS_ICONS } from '@/Components/AmcBadges';
import FlashMessages from '@/Components/FlashMessages';
import PageHeader from '@/Components/PageHeader';
import RecordList, { ListEmpty, NoCompany } from '@/Components/RecordList';
import StatCard from '@/Components/StatCard';
import VisitSchedule, { AddVisitsDialog, useVisitTiming, VisitProgress } from '@/Components/VisitSchedule';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { Head, Link, router } from '@inertiajs/react';
import {
    BellRingIcon,
    Building2Icon,
    CalendarCheckIcon,
    CalendarClockIcon,
    CalendarDaysIcon,
    CalendarPlusIcon,
    CircleAlertIcon,
    ClipboardCheckIcon,
    ExternalLinkIcon,
    FileStackIcon,
    SirenIcon,
    XIcon,
} from 'lucide-react';
import { useState } from 'react';

const DUE_ICONS = { overdue: CircleAlertIcon, alert: BellRingIcon, this_week: CalendarClockIcon, next_30_days: CalendarDaysIcon };

/**
 * The one contract the list is narrowed to: what it is and where, its
 * term, how far its schedule has got, with a way to open it, add its
 * visits, or go back to every contract.
 */
function FocusedContract({ contract, addButton }) {
    const { t, formatDate } = useTranslation();
    const Icon = SERVICE_ICONS[contract.service] ?? FileStackIcon;

    return (
        <section aria-label={t('amcs.visitsPage.focus.label', { number: contract.number })} className="flex flex-col gap-4 rounded-xl bg-card p-4 shadow-(--card-shadow) ring-1 ring-foreground/10 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-cyan/10 text-brand-ink">
                        <Icon className="size-5" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-heading text-base font-bold">{t('amcs.visitsPage.focus.label', { number: contract.number })}</h2>
                            <ContractStateBadge state={contract.state} />
                        </div>
                        <p dir="auto" className="truncate text-[0.8125rem] text-muted-foreground">
                            {[t(amcNavTitle(contract.service)), contract.property, contract.vendor].filter(Boolean).join(' · ')}
                        </p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                            {t('amcs.visitsPage.focus.term', { start: formatDate(contract.startDate), end: formatDate(contract.endDate) })} ·{' '}
                            {t(`amcs.visitFrequencies.${contract.visitFrequency}`)}
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={route('amc-visits.index')} />}>
                        <XIcon data-icon="inline-start" />
                        {t('amcs.visitsPage.focus.showAll')}
                    </Button>
                    <Button variant="outline" size="sm" nativeButton={false} render={<Link href={contract.url} />}>
                        <ExternalLinkIcon data-icon="inline-start" />
                        {t('amcs.visitsPage.focus.open')}
                    </Button>
                    {contract.canSchedule && addButton}
                </div>
            </div>
            {contract.progress.total > 0 && <VisitProgress progress={contract.progress} />}
            {!contract.canSchedule && contract.progress.open === 0 && ['expired', 'cancelled'].includes(contract.state) && (
                <p className="text-[0.8125rem] text-muted-foreground">{t('amcs.visitsPage.focus.closed')}</p>
            )}
        </section>
    );
}

/**
 * Every visit on the maintenance contractors' schedules, such as the pest
 * control company's treatments, across every property: what is overdue
 * or close, what is coming up and what was done, with each visit updated
 * from the list, and new ones added to any contract. The contracts to add
 * them to (`schedulable`) are only fetched when Add visits is pressed.
 * Narrowed to one contract (`focus`), the list is that contract's visit
 * schedule, and Add visits starts with it.
 */
export default function Visits({ company, filters, period, facets, summary, focus, visits, schedulable }) {
    const { t, formatNumber, formatDate } = useTranslation();
    const can = useCan();
    const timing = useVisitTiming();
    const [isAddingVisits, setIsAddingVisits] = useState(false);
    const [isLoadingContracts, setIsLoadingContracts] = useState(false);
    const title = t('amcs.visitsPage.title');
    const needsAttention = company ? summary.overdue + summary.due : 0;

    const openAddVisits = () =>
        router.reload({
            only: ['schedulable'],
            onStart: () => setIsLoadingContracts(true),
            onSuccess: () => setIsAddingVisits(true),
            onFinish: () => setIsLoadingContracts(false),
        });

    const addButton = (size) =>
        company &&
        can('amc_visits.manage') && (
            <Button size={size} onClick={openAddVisits} disabled={isLoadingContracts}>
                {isLoadingContracts ? <Spinner data-icon="inline-start" /> : <CalendarPlusIcon data-icon="inline-start" />}
                {t('amcs.schedule.add')}
            </Button>
        );

    return (
        <DashboardLayout>
            <Head title={title} />

            <PageHeader
                breadcrumbs={[{ label: t('nav.contractsMenu') }, { label: title }]}
                title={title}
                count={visits?.total}
                description={t('amcs.visitsPage.description')}
                actions={!focus?.canSchedule && addButton()}
            />

            <FlashMessages />

            {company === null ? (
                <NoCompany icon={CalendarCheckIcon} />
            ) : (
                <>
                    <section aria-label={t('amcs.visitsPage.stats.label')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                        <StatCard
                            icon={SirenIcon}
                            tone={needsAttention > 0 ? 'warning' : 'success'}
                            label={t('amcs.visitsPage.stats.attention')}
                            value={formatNumber(needsAttention)}
                            detail={
                                needsAttention > 0
                                    ? t('amcs.visitsPage.stats.attentionDetail', { overdue: summary.overdue, due: summary.due })
                                    : t('amcs.visitsPage.stats.allClear')
                            }
                            href={needsAttention > 0 ? route('amc-visits.index', { due: ['overdue', 'alert'] }) : undefined}
                        />
                        <StatCard
                            icon={CalendarClockIcon}
                            label={t('amcs.visitsPage.stats.thisWeek')}
                            value={formatNumber(summary.thisWeek)}
                            detail={t('amcs.visitsPage.stats.thisWeekDetail')}
                            href={summary.thisWeek > 0 ? route('amc-visits.index', { due: ['this_week'] }) : undefined}
                        />
                        <StatCard
                            icon={CalendarCheckIcon}
                            tone="gold"
                            label={t('amcs.visitsPage.stats.next')}
                            value={summary.next ? formatDate(summary.next.scheduledOn) : '—'}
                            detail={
                                summary.next
                                    ? `${timing(summary.next)} · ${summary.next.contract.property?.name ?? summary.next.contract.number}`
                                    : t('amcs.visitsPage.stats.noNext')
                            }
                            href={summary.next?.contract.url}
                        />
                        <StatCard
                            icon={ClipboardCheckIcon}
                            tone="success"
                            label={t('amcs.visitsPage.stats.done')}
                            value={formatNumber(summary.doneThisMonth)}
                            detail={t('amcs.visitsPage.stats.doneDetail')}
                        />
                    </section>

                    {focus && <FocusedContract contract={focus} addButton={addButton('sm')} />}

                    <RecordList
                        routeName="amc-visits.index"
                        filters={filters}
                        period={period}
                        facets={{
                            due: facets.due.map((option) => ({ ...option, label: t(`amcs.visitsPage.due.${option.value}`), icon: DUE_ICONS[option.value] })),
                            status: facets.status.map((option) => ({ ...option, label: t(`amcs.visitStatuses.${option.value}`), icon: VISIT_STATUS_ICONS[option.value] })),
                            service: facets.service
                                .filter((option) => option.count > 0 || filters.service.includes(option.value))
                                .map((option) => ({ ...option, label: t(amcNavTitle(option.value)), icon: FileStackIcon })),
                            contract: facets.contract
                                .filter((option) => option.count > 0 || filters.contract.includes(option.value))
                                .map((option) => ({
                                    ...option,
                                    label: option.property ? `${option.label} · ${option.property}` : option.label,
                                    icon: SERVICE_ICONS[option.service] ?? FileStackIcon,
                                })),
                            properties: facets.properties.map((option) => ({ ...option, icon: Building2Icon })),
                        }}
                        labels={{
                            due: t('amcs.visitsPage.filters.due'),
                            status: t('amcs.visitsPage.filters.status'),
                            service: t('amcs.visitsPage.filters.service'),
                            contract: t('amcs.visitsPage.filters.contract'),
                            properties: t('amcs.filters.properties'),
                        }}
                        only={['visits', 'facets', 'summary', 'focus']}
                        paginator={visits}
                        searchLabel={t('amcs.visitsPage.searchLabel')}
                        searchPlaceholder={t('amcs.visitsPage.searchPlaceholder')}
                        empty={<ListEmpty icon={CalendarCheckIcon} title={t('amcs.visitsPage.empty.title')} description={t('amcs.visitsPage.empty.description')} />}
                    >
                        <VisitSchedule visits={visits.data} showContract />
                    </RecordList>
                </>
            )}

            {isAddingVisits && schedulable && (
                <AddVisitsDialog contracts={schedulable} initialContractId={focus?.id ?? null} open onOpenChange={(open) => !open && setIsAddingVisits(false)} />
            )}
        </DashboardLayout>
    );
}
