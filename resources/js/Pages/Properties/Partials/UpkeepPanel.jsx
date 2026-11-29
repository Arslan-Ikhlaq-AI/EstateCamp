import { ContractStateBadge, SERVICE_ICONS, amcNavTitle, amcRoute } from '@/Components/AmcBadges';
import { SectionCard } from '@/Components/DetailCards';
import { Button } from '@/components/ui/button';
import { daysFromToday } from '@/hooks/use-leasing-format';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { ChevronRightIcon, WrenchIcon } from 'lucide-react';
import SectionLink from './SectionLink';
import { Kicker, StatementLine } from './Statement';

/**
 * One running maintenance contract: its kind, the contractor, the next
 * visit (red once its day has passed) and when it ends or starts, opening
 * the contract when allowed.
 */
function ServiceContract({ contract }) {
    const { t, formatDate } = useTranslation();
    const can = useCan();
    const Icon = SERVICE_ICONS[contract.service] ?? WrenchIcon;
    const href = can(`amc_${contract.service}.view`)
        ? route(amcRoute(contract.service, 'show'), contract.id)
        : can('amc_visits.view')
          ? route('amcs.contract', contract.id)
          : null;
    const Row = href ? Link : 'div';
    const isVisitLate = contract.nextVisitOn !== null && daysFromToday(contract.nextVisitOn) < 0;

    return (
        <li>
            <Row
                {...(href && { href })}
                className={cn(
                    'flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 ring-foreground/[0.08]',
                    href && 'transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none',
                )}
            >
                <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center self-start rounded-lg bg-muted text-muted-foreground">
                    <Icon className="size-4" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5 leading-tight">
                    <div className="flex min-w-0 items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium">{t(amcNavTitle(contract.service))}</span>
                        <ContractStateBadge state={contract.state} />
                    </div>
                    <span dir="auto" className="truncate text-xs text-muted-foreground">
                        {contract.vendor}
                    </span>
                    <span className="flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums">
                        {contract.nextVisitOn && (
                            <span className={cn('whitespace-nowrap', isVisitLate && 'font-medium text-destructive')}>
                                {t(isVisitLate ? 'propertyShow.upkeep.visitLate' : 'propertyShow.upkeep.nextVisit', { date: formatDate(contract.nextVisitOn) })}
                            </span>
                        )}
                        <span className="whitespace-nowrap">
                            {t(contract.state === 'upcoming' ? 'propertyShow.upkeep.startsOn' : 'propertyShow.upkeep.endsOn', {
                                date: formatDate(contract.state === 'upcoming' ? contract.startsOn : contract.endsOn),
                            })}
                        </span>
                    </span>
                </div>
                {href && <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />}
            </Row>
        </li>
    );
}

/**
 * Keeping the property up: its repairs by where they stand with a way to
 * report a problem, and its running maintenance contracts, side by side
 * when the card is wide. Each part shows only to those who may see it.
 */
export default function UpkeepPanel({ property, upkeep }) {
    const { t, formatNumber } = useTranslation();
    const can = useCan();
    const { jobs, contracts } = upkeep;
    const maySeeContracts = can('amc_visits.view') || Object.keys(SERVICE_ICONS).some((service) => can(`amc_${service}.view`));

    return (
        <SectionCard
            icon={WrenchIcon}
            iconTone="orange"
            title={t('propertyShow.upkeep.title')}
            description={t('propertyShow.upkeep.description')}
            action={jobs && <SectionLink href={route('maintenance.index', { properties: [property.code] })}>{t('propertyShow.upkeep.allRepairs')}</SectionLink>}
            contentClassName="@container"
        >
            <div className={cn('grid gap-5', jobs && maySeeContracts && '@3xl:grid-cols-[18rem_minmax(0,1fr)] @3xl:gap-8')}>
                {jobs && (
                    <section aria-labelledby="upkeep-repairs" className="flex min-w-0 flex-col gap-1">
                        <Kicker className="mb-1">
                            <span id="upkeep-repairs">{t('propertyShow.upkeep.repairs')}</span>
                        </Kicker>
                        <dl className="flex flex-col divide-y divide-border/70">
                            <StatementLine
                                label={t('propertyShow.upkeep.open')}
                                value={formatNumber(jobs.open)}
                                swatch="bg-warning"
                                className={jobs.open > 0 ? 'text-warning' : 'text-muted-foreground'}
                            />
                            <StatementLine label={t('propertyShow.upkeep.inProgress')} value={formatNumber(jobs.inProgress)} swatch="bg-chart-1" />
                            <StatementLine label={t('propertyShow.upkeep.fixedThisYear')} value={formatNumber(jobs.fixedThisYear)} swatch="bg-success" className="text-success" />
                        </dl>
                        {can('maintenance.create') && (
                            <Button variant="outline" size="sm" className="mt-2 self-start" nativeButton={false} render={<Link href={route('maintenance.create', { property: property.id })} />}>
                                <WrenchIcon data-icon="inline-start" />
                                {t('maintenance.reportProblem')}
                            </Button>
                        )}
                    </section>
                )}

                {maySeeContracts && (
                    <section
                        aria-labelledby="upkeep-contracts"
                        className={cn('flex min-w-0 flex-col gap-3', jobs && 'border-t pt-5 @3xl:border-t-0 @3xl:border-s @3xl:ps-8 @3xl:pt-0')}
                    >
                        <Kicker>
                            <span id="upkeep-contracts">{t('propertyShow.upkeep.contracts')}</span>
                        </Kicker>
                        {contracts.length === 0 ? (
                            <p className="text-sm text-muted-foreground">{t('propertyShow.upkeep.noContracts')}</p>
                        ) : (
                            <ul className="grid gap-2 @5xl:grid-cols-2">
                                {contracts.map((contract) => (
                                    <ServiceContract key={contract.id} contract={contract} />
                                ))}
                            </ul>
                        )}
                    </section>
                )}
            </div>
        </SectionCard>
    );
}
