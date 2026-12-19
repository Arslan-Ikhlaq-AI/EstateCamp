import ChequeSchedule from '@/Components/ChequeSchedule';
import { ContractNoticeCell } from '@/Components/ContractNotice';
import { SectionCard } from '@/Components/DetailCards';
import { ContractStatusBadge, ToneBadge } from '@/Components/LeasingBadges';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useLeasingFormat } from '@/hooks/use-leasing-format';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { Link } from '@inertiajs/react';
import {
    Building2Icon,
    CalendarClockIcon,
    ChevronDownIcon,
    ChevronsDownUpIcon,
    ChevronsUpDownIcon,
    CircleAlertIcon,
    ExternalLinkIcon,
    FileTextIcon,
    InfoIcon,
    UserIcon,
} from 'lucide-react';
import { useState } from 'react';
import SectionLink from './SectionLink';
import { ChequeBar, StageCounts } from './TenantClientCard';

/**
 * Contracts ending within this many days have their days left flagged.
 */
const ENDING_SOON_DAYS = 90;

/**
 * One client contract as a row that opens: its number and status, the
 * client, its term and what it rents here, how far its cheques have got
 * and its rent a month here. Open, it lists every cheque of the contract,
 * each of which can be marked cashed, recorded, cancelled or replaced in
 * place. Without cheques to show, the row stays closed.
 */
function ContractRow({ contract, currency, chequeStatuses, banks, isOpen, onOpenChange }) {
    const { t, formatCurrency, formatNumber } = useTranslation();
    const { period, unitsSummary } = useLeasingFormat();
    const can = useCan();
    const hasCheques = contract.cheques !== null;
    const endsSoon = contract.status === 'active' && contract.daysLeft >= 0 && contract.daysLeft <= ENDING_SOON_DAYS;
    const ClientIcon = contract.client.type === 'company' ? Building2Icon : UserIcon;
    const details = [
        period(contract.startDate, contract.endDate),
        unitsSummary(contract.units),
        contract.people > 0 && t('leasing.holdings.people', { count: formatNumber(contract.people) }),
    ]
        .filter(Boolean)
        .join(' · ');

    return (
        <Collapsible open={isOpen} onOpenChange={onOpenChange}>
            <div className="flex flex-col gap-3 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:gap-6 lg:px-6">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/8 text-primary dark:bg-primary/20 dark:text-brand-cyan">
                        <FileTextIcon aria-hidden="true" className="size-4" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                            {can('contracts.view') ? (
                                <Link href={route('contracts.show', contract.id)} className="font-semibold underline-offset-4 hover:text-brand-ink hover:underline">
                                    {contract.number}
                                </Link>
                            ) : (
                                <span className="font-semibold">{contract.number}</span>
                            )}
                            <ContractStatusBadge status={contract.status} />
                            {endsSoon && (
                                <ToneBadge tone="warning" icon={CalendarClockIcon}>
                                    {t('leasing.common.daysLeft', { count: contract.daysLeft })}
                                </ToneBadge>
                            )}
                        </div>
                        <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
                            <ClientIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                            {can('clients.view') ? (
                                <Link href={route('clients.show', contract.client.id)} dir="auto" className="truncate underline-offset-4 hover:text-brand-ink hover:underline">
                                    {contract.client.name}
                                </Link>
                            ) : (
                                <span dir="auto" className="truncate">
                                    {contract.client.name}
                                </span>
                            )}
                        </span>
                        <span className="text-xs text-muted-foreground tabular-nums">{details}</span>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-6 gap-y-3 ps-12 lg:flex-nowrap lg:ps-0">
                    <ContractNoticeCell contract={contract} withActions />
                    {hasCheques && (
                        <div className="flex items-center gap-2 sm:w-64">
                            <ChequeBar stages={contract.chequeSummary.stages} total={contract.cheques.filter((cheque) => cheque.status !== 'cancelled').length} />
                            {contract.chequeSummary.overdue.count > 0 && (
                                <ToneBadge tone="danger" icon={CircleAlertIcon}>
                                    {t('propertyShow.contracts.overdue', { count: formatNumber(contract.chequeSummary.overdue.count) })}
                                </ToneBadge>
                            )}
                        </div>
                    )}
                    <div className="flex min-w-28 flex-col items-end">
                        <span className="font-bold whitespace-nowrap tabular-nums">{formatCurrency(contract.monthlyValue, currency)}</span>
                        <span className="text-xs text-muted-foreground">{t('propertyShow.clients.perMonth')}</span>
                    </div>
                    {hasCheques && (
                        <CollapsibleTrigger render={<Button variant={isOpen ? 'secondary' : 'outline'} size="sm" className="group min-w-36 justify-between" />}>
                            {isOpen ? t('propertyShow.contracts.hideCheques') : t('propertyShow.contracts.showCheques', { count: contract.cheques.length })}
                            <span className="sr-only"> {contract.number}</span>
                            <ChevronDownIcon data-icon="inline-end" className="transition-transform group-data-[panel-open]:rotate-180" />
                        </CollapsibleTrigger>
                    )}
                </div>
            </div>

            {hasCheques && (
                <CollapsibleContent>
                    <div className="flex flex-col gap-4 border-t bg-muted/25 px-4 py-5 sm:px-5 lg:px-6">
                        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/[0.08]">
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3">
                                <h4 className="me-auto font-heading text-[0.9375rem] font-semibold">{t('propertyShow.contracts.cheques')}</h4>
                                <StageCounts summary={contract.chequeSummary} />
                            </div>
                            {contract.cheques.length > 0 ? (
                                <ChequeSchedule cheques={contract.cheques} currency={currency} statuses={chequeStatuses} banks={banks} quickSettle />
                            ) : (
                                <p className="px-4 py-4 text-sm text-muted-foreground">{t('propertyShow.contracts.noCheques')}</p>
                            )}
                        </div>
                        {can('contracts.view') && (
                            <Button variant="outline" size="sm" className="self-start" nativeButton={false} render={<Link href={route('contracts.show', contract.id)} />}>
                                <ExternalLinkIcon data-icon="inline-start" />
                                {t('propertyShow.contracts.open')}
                            </Button>
                        )}
                    </div>
                </CollapsibleContent>
            )}
        </Collapsible>
    );
}

/**
 * Every client contract renting units in the property, live ones first,
 * each opening to all of its cheques. Above them, how many cheques the
 * contracts have at each stage (`summary`), and a button to open or close
 * them all.
 */
export function ClientContracts({ property, contracts, summary, chequeStatuses, banks, currency }) {
    const { t } = useTranslation();
    const can = useCan();
    const [openIds, setOpenIds] = useState([]);
    const withCheques = contracts.filter((contract) => contract.cheques !== null);
    const allOpen = withCheques.length > 0 && withCheques.every((contract) => openIds.includes(contract.id));
    const mayMove = can('cheques.status') && withCheques.some((contract) => contract.cheques.length > 0);

    return (
        <SectionCard
            icon={FileTextIcon}
            iconTone="navy"
            title={t('propertyShow.contracts.title')}
            description={t('propertyShow.contracts.description')}
            action={can('contracts.view') && <SectionLink href={route('properties.tenant-contracts', property.id)}>{t('properties.actions.tenantContracts')}</SectionLink>}
            flush
        >
            {contracts.length === 0 ? (
                <p className="px-4 py-5 text-sm text-muted-foreground sm:px-5 lg:px-6">{t('propertyShow.contracts.empty')}</p>
            ) : (
                <>
                    <div className="flex flex-col gap-3 px-4 py-4 sm:px-5 lg:px-6">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                            <span className="text-sm font-semibold">{t('propertyShow.contracts.count', { count: contracts.length })}</span>
                            {summary && <StageCounts summary={summary} />}
                            {withCheques.length > 1 && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="ms-auto"
                                    onClick={() => setOpenIds(allOpen ? [] : withCheques.map((contract) => contract.id))}
                                >
                                    {allOpen ? <ChevronsDownUpIcon data-icon="inline-start" /> : <ChevronsUpDownIcon data-icon="inline-start" />}
                                    {allOpen ? t('propertyShow.contracts.closeAll') : t('propertyShow.contracts.openAll')}
                                </Button>
                            )}
                        </div>
                        {mayMove && (
                            <p className="flex items-start gap-2 text-[0.8125rem] text-muted-foreground">
                                <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                                {t('propertyShow.contracts.chequesHint')}
                            </p>
                        )}
                    </div>
                    <div className="flex flex-col divide-y border-t">
                        {contracts.map((contract) => (
                            <ContractRow
                                key={contract.id}
                                contract={contract}
                                currency={currency}
                                chequeStatuses={chequeStatuses}
                                banks={banks}
                                isOpen={openIds.includes(contract.id)}
                                onOpenChange={(isOpen) => setOpenIds((ids) => (isOpen ? [...ids, contract.id] : ids.filter((id) => id !== contract.id)))}
                            />
                        ))}
                    </div>
                </>
            )}
        </SectionCard>
    );
}
