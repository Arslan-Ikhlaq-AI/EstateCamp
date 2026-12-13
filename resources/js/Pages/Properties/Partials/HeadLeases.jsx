import ChequeSchedule from '@/Components/ChequeSchedule';
import { SectionCard } from '@/Components/DetailCards';
import { LeaseStatusBadge, ToneBadge } from '@/Components/LeasingBadges';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useLeasingFormat } from '@/hooks/use-leasing-format';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { Building2Icon, CalendarClockIcon, ChevronDownIcon, CircleAlertIcon, ExternalLinkIcon, GiftIcon, InfoIcon, KeyRoundIcon, PenLineIcon, PlusIcon } from 'lucide-react';
import { useState } from 'react';
import LandlordCard from './LandlordCard';
import { LEASE_WARNING_DAYS } from './PropertyBadges';
import { useDrawn } from './Statement';

/**
 * A warning under a lease: red for cheques past their date, gold for
 * cheques to write now.
 */
export function Warning({ tone, children }) {
    return (
        <p
            className={cn(
                'flex items-center gap-2 rounded-lg px-3 py-2 text-[0.8125rem] font-medium ring-1',
                tone === 'danger' ? 'bg-destructive/[0.06] text-destructive ring-destructive/20' : 'bg-gold/12 text-gold-ink ring-gold/30',
            )}
        >
            {tone === 'danger' ? <CircleAlertIcon aria-hidden="true" className="size-4 shrink-0" /> : <PenLineIcon aria-hidden="true" className="size-4 shrink-0" />}
            <span className="min-w-0 flex-1">{children}</span>
        </p>
    );
}

/**
 * How much of a lease is paid, as a thin bar and its share.
 */
function PaidBar({ lease }) {
    const { t, formatPercent } = useTranslation();
    const isDrawn = useDrawn();
    const total = lease.paid + lease.outstanding;

    if (total <= 0) {
        return null;
    }

    const share = (lease.paid / total) * 100;

    return (
        <div className="flex items-center gap-2.5">
            <div className="h-1.5 w-36 overflow-hidden rounded-full bg-gold/25 sm:w-48">
                <div
                    className="h-full rounded-full bg-success transition-[width] duration-1000 ease-out motion-reduce:transition-none"
                    style={{ width: `${isDrawn ? share : 0}%` }}
                />
            </div>
            <span className={cn('text-xs font-semibold tabular-nums', share >= 100 ? 'text-success' : 'text-gold-ink')}>
                {t('propertyShow.lease.paidShare', { percent: formatPercent(share) })}
            </span>
        </div>
    );
}

/**
 * What a lease has paid, has left to pay and pays next, ruled apart; on a
 * phone, stacked two to a line.
 */
function LeaseFigures({ lease, currency }) {
    const { t, formatCurrency, formatDate } = useTranslation();
    const figures = [
        { key: 'paid', label: t('propertyShow.lease.paid'), value: formatCurrency(lease.paid, currency), tone: lease.paid > 0 ? 'text-success' : 'text-muted-foreground' },
        {
            key: 'left',
            label: t('propertyShow.lease.leftToPay'),
            value: formatCurrency(lease.outstanding, currency),
            tone: lease.outstanding > 0 ? 'text-gold-ink' : 'text-muted-foreground',
        },
        {
            key: 'next',
            label: t('propertyShow.lease.nextCheque'),
            value: lease.nextPayment ? formatCurrency(lease.nextPayment.amount, currency) : t('propertyShow.lease.allPaid'),
            detail: lease.nextPayment && formatDate(lease.nextPayment.dueDate),
            tone: lease.nextPayment ? 'text-foreground' : 'text-success',
        },
    ];

    return (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 sm:gap-x-0 sm:divide-x sm:divide-foreground/[0.08] xl:w-[30rem]">
            {figures.map((figure) => (
                <div key={figure.key} className="flex min-w-0 flex-col gap-0.5 sm:px-4 sm:first:ps-0 sm:last:pe-0">
                    <dt className="truncate text-xs text-muted-foreground">{figure.label}</dt>
                    <dd className={cn('truncate font-heading text-[0.9375rem] font-bold tabular-nums', figure.tone)} title={figure.value}>
                        {figure.value}
                    </dd>
                    {figure.detail && <dd className="truncate text-xs text-muted-foreground tabular-nums">{figure.detail}</dd>}
                </div>
            ))}
        </dl>
    );
}

/**
 * The deposit given to the landlord: its amount, then how it was given.
 */
function DepositValue({ lease, currency }) {
    const { t, formatCurrency, formatDate } = useTranslation();
    const deposit = lease.deposit;
    const how =
        deposit.deposit_method === 'cheque'
            ? [
                  t('leasing.deposit.methods.cheque'),
                  deposit.deposit_cheque_number && t('leasing.cheques.number', { number: deposit.deposit_cheque_number }),
                  deposit.deposit_bank_name,
                  deposit.deposit_cheque_date && formatDate(deposit.deposit_cheque_date),
              ]
            : [deposit.deposit_method ? t(`leasing.deposit.methods.${deposit.deposit_method}`) : t('leasing.deposit.show.notRecorded')];

    return (
        <>
            {formatCurrency(lease.securityDeposit, currency)}
            <span className="block text-xs font-normal text-muted-foreground">{how.filter(Boolean).join(' · ')}</span>
        </>
    );
}

/**
 * A lease's terms in a row of label and value pairs.
 */
function LeaseTerms({ lease, currency }) {
    const { t, formatCurrency } = useTranslation();
    const can = useCan();
    const terms = [
        { key: 'rent', label: t('leasing.headLeases.form.fields.annualRent'), value: formatCurrency(lease.annualRent, currency) },
        {
            key: 'payments',
            label: t('propertyShow.lease.payments'),
            value: t('leasing.headLeases.instalments', { count: lease.paymentsPerYear, amount: formatCurrency(lease.installmentAmount, currency) }),
        },
        lease.securityDeposit > 0 && { key: 'deposit', label: t('leasing.deposit.title'), value: <DepositValue lease={lease} currency={currency} /> },
        lease.ejariNumber && {
            key: 'ejari',
            label: t('leasing.common.ejariNumber'),
            value: (
                <span dir="ltr" className="font-mono text-[0.8125rem]">
                    {lease.ejariNumber}
                </span>
            ),
        },
        lease.noticePeriodDays !== null && { key: 'notice', label: t('leasing.headLeases.form.fields.noticeDays'), value: t('leasing.common.days', { count: lease.noticePeriodDays }) },
        lease.renewedFrom && {
            key: 'renews',
            label: t('leasing.headLeases.show.renewedFrom'),
            value: can('head_leases.view') ? (
                <Link href={route('head-leases.show', lease.renewedFrom.id)} className="font-mono text-brand-ink underline-offset-4 hover:underline">
                    {lease.renewedFrom.number}
                </Link>
            ) : (
                <span className="font-mono">{lease.renewedFrom.number}</span>
            ),
        },
    ].filter(Boolean);

    return (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-3 2xl:grid-cols-6">
            {terms.map((term) => (
                <div key={term.key} className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-xs text-muted-foreground">{term.label}</dt>
                    <dd className="text-sm font-semibold break-words tabular-nums">{term.value}</dd>
                </div>
            ))}
        </dl>
    );
}

/**
 * One head lease as a row that opens: its number, status and term, what
 * is paid and left to pay, and the next cheque. Open, it shows its terms,
 * any cheques past their date or to write now, and every cheque to the
 * landlord, each of which can be marked paid, recorded, cancelled or
 * replaced in place. Without cheques to show, the row only gives its terms.
 * `showProperty` names the leased property, for pages listing leases on
 * more than one.
 */
export function LeaseRow({ lease, currency, chequeStatuses, banks, isOpen, onOpenChange, showProperty = false }) {
    const { t, formatCurrency, formatDate } = useTranslation();
    const { period } = useLeasingFormat();
    const can = useCan();
    const hasCheques = lease.cheques !== null;
    const terms = [
        period(lease.startDate, lease.endDate),
        ...(lease.rentFree ? [t('leasing.rentFree.holdsUntilShort', { date: formatDate(lease.possessionEndDate) })] : []),
        t('propertyShow.lease.perYear', { amount: formatCurrency(lease.annualRent, currency) }),
    ];
    const endsSoon = lease.status === 'active' && lease.daysLeft >= 0 && lease.daysLeft <= LEASE_WARNING_DAYS;
    const number = can('head_leases.view') ? (
        <Link href={route('head-leases.show', lease.id)} className="font-mono text-[0.9375rem] font-bold tracking-tight underline-offset-4 hover:text-brand-ink hover:underline">
            {lease.number}
        </Link>
    ) : (
        <span className="font-mono text-[0.9375rem] font-bold tracking-tight">{lease.number}</span>
    );

    return (
        <Collapsible open={isOpen} onOpenChange={onOpenChange}>
            <div className="flex flex-col gap-4 px-4 py-4 sm:px-5 lg:px-6 xl:flex-row xl:items-center xl:gap-8">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span
                        className={cn(
                            'mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl',
                            lease.status === 'active' ? 'bg-gold/20 text-gold-ink' : 'bg-muted text-muted-foreground',
                        )}
                    >
                        <KeyRoundIcon aria-hidden="true" className="size-5" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                            {number}
                            <LeaseStatusBadge status={lease.status} />
                            {endsSoon && (
                                <ToneBadge tone="warning" icon={CalendarClockIcon}>
                                    {t('leasing.common.daysLeft', { count: lease.daysLeft })}
                                </ToneBadge>
                            )}
                            {lease.rentFree && (
                                <ToneBadge tone="success" icon={GiftIcon}>
                                    {lease.rentFree.isNow ? t('leasing.rentFree.now') : t('leasing.rentFree.badge', { count: lease.rentFree.months })}
                                </ToneBadge>
                            )}
                        </div>
                        {showProperty && (
                            <span className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5 text-sm font-semibold">
                                <Building2Icon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                                {can('properties.view') ? (
                                    <Link href={route('properties.show', lease.property.id)} dir="auto" className="underline-offset-4 hover:text-brand-ink hover:underline">
                                        {lease.property.name}
                                    </Link>
                                ) : (
                                    <span dir="auto">{lease.property.name}</span>
                                )}
                                <span className="font-mono text-xs font-normal text-muted-foreground">{lease.property.code}</span>
                            </span>
                        )}
                        <span className="text-xs text-muted-foreground tabular-nums">
                            {terms.join(' · ')}
                        </span>
                        {lease.rentFree && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-success tabular-nums">
                                <GiftIcon aria-hidden="true" className="size-3.5" />
                                {t('leasing.rentFree.period', { period: period(lease.rentFree.from, lease.rentFree.until) })}
                            </span>
                        )}
                        {hasCheques && <PaidBar lease={lease} />}
                    </div>
                </div>

                {hasCheques && (
                    <div className="flex flex-col gap-3 ps-13 sm:flex-row sm:items-center sm:justify-between sm:gap-6 xl:ps-0">
                        <LeaseFigures lease={lease} currency={currency} />
                        <CollapsibleTrigger render={<Button variant={isOpen ? 'secondary' : 'outline'} size="sm" className="group shrink-0 self-start sm:self-center" />}>
                            {isOpen ? t('propertyShow.lease.hideCheques') : t('propertyShow.lease.showCheques', { count: lease.cheques.length })}
                            <span className="sr-only"> {lease.number}</span>
                            <ChevronDownIcon data-icon="inline-end" className="transition-transform group-data-[panel-open]:rotate-180" />
                        </CollapsibleTrigger>
                    </div>
                )}
            </div>

            {hasCheques && (
                <CollapsibleContent>
                    <div className="flex flex-col gap-5 border-t bg-muted/25 px-4 py-5 sm:px-5 lg:px-6">
                        <LeaseTerms lease={lease} currency={currency} />

                        {(lease.overdue > 0 || lease.toWrite > 0) && (
                            <div className="flex flex-col gap-2">
                                {lease.overdue > 0 && <Warning tone="danger">{t('propertyShow.lease.overdue', { count: lease.overdue })}</Warning>}
                                {lease.toWrite > 0 && <Warning tone="gold">{t('propertyShow.lease.toWrite', { count: lease.toWrite })}</Warning>}
                            </div>
                        )}

                        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/[0.08]">
                            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b px-4 py-3">
                                <h4 className="font-heading text-[0.9375rem] font-semibold">{t('propertyShow.lease.cheques')}</h4>
                                <span className="text-xs text-muted-foreground tabular-nums">{t('leasing.cheques.count', { count: lease.cheques.length })}</span>
                            </div>
                            {lease.cheques.length > 0 ? (
                                <ChequeSchedule cheques={lease.cheques} currency={currency} statuses={chequeStatuses} banks={banks} quickSettle />
                            ) : (
                                <p className="px-4 py-4 text-sm text-muted-foreground">{t('propertyShow.lease.noCheques')}</p>
                            )}
                        </div>

                        {can('head_leases.view') && (
                            <Button variant="outline" size="sm" className="self-start" nativeButton={false} render={<Link href={route('head-leases.show', lease.id)} />}>
                                <ExternalLinkIcon data-icon="inline-start" />
                                {t('propertyShow.lease.open')}
                            </Button>
                        )}
                    </div>
                </CollapsibleContent>
            )}
        </Collapsible>
    );
}

/**
 * Who the property is leased from and every head lease with them, the
 * newest first, each opening to all of its cheques to the landlord. The
 * running lease starts open. A leased property with no lease offers to
 * add one.
 */
export default function HeadLeases({ property, landlord, leases, chequeStatuses, banks, currency }) {
    const { t } = useTranslation();
    const can = useCan();
    const [openIds, setOpenIds] = useState(() => (property.lease ? [property.lease.id] : leases.slice(0, 1).map((lease) => lease.id)));
    const isMissing = !property.lease && property.ownership === 'leased';
    const mayAdd = can('head_leases.create') && property.ownership === 'leased' && !leases.some((lease) => lease.status === 'active');
    const mayMove = can('cheques.status') && leases.some((lease) => lease.cheques?.length > 0);

    return (
        <SectionCard
            icon={KeyRoundIcon}
            iconTone="gold"
            title={t('propertyShow.lease.title')}
            description={t('propertyShow.lease.description')}
            action={
                mayAdd && (
                    <Button variant="outline" size="sm" nativeButton={false} render={<Link href={route('head-leases.create', { property: property.id })} />}>
                        <PlusIcon data-icon="inline-start" />
                        {t('propertyShow.lease.add')}
                    </Button>
                )
            }
            flush
        >
            {landlord && (
                <div className="px-4 py-5 sm:px-5 lg:px-6">
                    <LandlordCard landlord={landlord} />
                </div>
            )}

            {mayMove && (
                <p className={cn('flex items-start gap-2 px-4 pb-4 text-[0.8125rem] text-muted-foreground sm:px-5 lg:px-6', !landlord && 'pt-5')}>
                    <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    {t('propertyShow.lease.chequesHint')}
                </p>
            )}

            {leases.length > 0 && (
                <div className="flex flex-col divide-y border-t">
                    {leases.map((lease) => (
                        <LeaseRow
                            key={lease.id}
                            lease={lease}
                            currency={currency}
                            chequeStatuses={chequeStatuses}
                            banks={banks}
                            isOpen={openIds.includes(lease.id)}
                            onOpenChange={(isOpen) => setOpenIds((ids) => (isOpen ? [...ids, lease.id] : ids.filter((id) => id !== lease.id)))}
                        />
                    ))}
                </div>
            )}

            {isMissing && (
                <p className="flex items-start gap-2 border-t px-4 py-5 text-sm text-muted-foreground sm:px-5 lg:px-6">
                    <InfoIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    {t('propertyShow.lease.none')}
                </p>
            )}
        </SectionCard>
    );
}
