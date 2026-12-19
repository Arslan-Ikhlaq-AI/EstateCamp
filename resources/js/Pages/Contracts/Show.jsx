import ActionDialog from '@/Components/ActionDialog';
import AgreementOccupants from '@/Components/AgreementOccupants';
import ChequeSchedule from '@/Components/ChequeSchedule';
import { ContractNoticeCard } from '@/Components/ContractNotice';
import DataTable from '@/Components/DataTable';
import { DetailList, SectionCard } from '@/Components/DetailCards';
import FlashMessages from '@/Components/FlashMessages';
import { TextareaField, TextField } from '@/Components/FormFields';
import { ContractStatusBadge, InvoiceStatusBadge, PartyTypeBadge } from '@/Components/LeasingBadges';
import PageHeader from '@/Components/PageHeader';
import PostButton from '@/Components/PostButton';
import PropertyHoldings from '@/Components/PropertyHoldings';
import StatCard from '@/Components/StatCard';
import VatCard from '@/Components/VatCard';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { todayIso, useLeasingFormat } from '@/hooks/use-leasing-format';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, Link, useForm } from '@inertiajs/react';
import {
    BanknoteIcon,
    CalendarClockIcon,
    CircleCheckIcon,
    FilePlusIcon,
    PencilIcon,
    RefreshCwIcon,
    UsersIcon,
    WalletCardsIcon,
    WalletIcon,
    XCircleIcon,
} from 'lucide-react';
import { useState } from 'react';
import AgreementMoneyCard from '../ExtraPayments/Partials/AgreementMoneyCard';
import DepositCard from '../ExtraPayments/Partials/DepositCard';
import DocumentsOnFile from '../HeadLeases/Partials/DocumentsOnFile';

function TerminateDialog({ contract, open, onOpenChange }) {
    const { t } = useTranslation();
    const form = useForm({ terminated_on: todayIso(), termination_reason: '' });

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('leasing.contracts.terminate.title', { number: contract.number })}
            description={t('leasing.contracts.terminate.description')}
            submitLabel={t('leasing.contracts.terminate.submit')}
            destructive
            processing={form.processing}
            onSubmit={() =>
                form.post(route('contracts.terminate', contract.id), {
                    preserveScroll: true,
                    onSuccess: () => onOpenChange(false),
                })
            }
        >
            <FieldGroup className="grid gap-4">
                <TextField
                    id="terminated_on"
                    type="date"
                    label={t('leasing.contracts.terminate.date')}
                    value={form.data.terminated_on}
                    onChange={(value) => form.setData('terminated_on', value)}
                    error={form.errors.terminated_on}
                    max={todayIso()}
                />
                <TextareaField
                    id="termination_reason"
                    label={t('leasing.contracts.terminate.reason')}
                    value={form.data.termination_reason}
                    onChange={(value) => form.setData('termination_reason', value)}
                    error={form.errors.termination_reason}
                    optional
                    rows={2}
                />
            </FieldGroup>
        </ActionDialog>
    );
}

/**
 * A count at the top of the cheques section, such as "4 / 9 in hand".
 */
function ChequeFigure({ label, value, tone = 'muted' }) {
    return (
        <div
            className={cn(
                'flex min-w-0 flex-col gap-0.5 rounded-xl px-3.5 py-2.5 ring-1',
                tone === 'warning' && 'bg-warning/[0.07] ring-warning/25',
                tone === 'danger' && 'bg-destructive/[0.06] ring-destructive/25',
                tone === 'success' && 'bg-success/[0.06] ring-success/20',
                tone === 'muted' && 'bg-muted/50 ring-foreground/[0.06]',
            )}
        >
            <span className="truncate text-xs text-muted-foreground">{label}</span>
            <span className="font-heading text-lg font-bold tabular-nums">{value}</span>
        </div>
    );
}

export default function Show({ contract, lines, occupants, invoices, documents, totals, nextPeriod, cheques, chequeStats, banks, chequeStatuses, can, currency }) {
    const { t, formatCurrency, formatMoney, formatDate, formatNumber } = useTranslation();
    const { period, lineLabel } = useLeasingFormat();
    const [isTerminating, setIsTerminating] = useState(false);
    const sleeps = lines.reduce((sum, line) => sum + line.capacity, 0);
    const propertyNames = [...new Set(lines.map((line) => line.property.name))].join(', ');

    return (
        <DashboardLayout>
            <Head title={contract.number} />

            <PageHeader
                breadcrumbs={[{ label: t('nav.tenants') }, { label: t('leasing.contracts.title'), href: route('contracts.index') }, { label: contract.number }]}
                title={contract.number}
                badge={<ContractStatusBadge status={contract.status} />}
                description={
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <Link href={route('clients.show', contract.client.id)} className="font-medium text-foreground underline-offset-4 hover:text-brand-ink hover:underline" dir="auto">
                            {contract.client.name}
                        </Link>
                        <PartyTypeBadge type={contract.client.type} />
                        <span>· {period(contract.startDate, contract.endDate)}</span>
                        {propertyNames && <span dir="auto">· {propertyNames}</span>}
                    </span>
                }
                actions={
                    <>
                        {can.edit && (
                            <Button variant="outline" nativeButton={false} render={<Link href={route('contracts.edit', contract.id)} />}>
                                <PencilIcon data-icon="inline-start" />
                                {t('leasing.common.edit')}
                            </Button>
                        )}
                        {can.terminate && (
                            <Button variant="outline" onClick={() => setIsTerminating(true)}>
                                <XCircleIcon data-icon="inline-start" />
                                {contract.status === 'draft' ? t('leasing.contracts.cancelDraft') : t('leasing.contracts.terminate.button')}
                            </Button>
                        )}
                        {can.renew && (
                            <PostButton variant="outline" href={route('contracts.renew', contract.id)} icon={RefreshCwIcon}>
                                {t('leasing.contracts.renew')}
                            </PostButton>
                        )}
                        {can.invoice && (
                            <PostButton href={route('contracts.invoices.store', contract.id)} icon={FilePlusIcon}>
                                {t('leasing.contracts.invoiceNext', { period: period(nextPeriod.start, nextPeriod.end) })}
                            </PostButton>
                        )}
                        {can.activate && (
                            <PostButton href={route('contracts.activate', contract.id)} icon={CircleCheckIcon}>
                                {t('leasing.contracts.activate')}
                            </PostButton>
                        )}
                    </>
                }
            />

            <FlashMessages errorKeys={['status', 'lines', 'invoice', 'cheques', 'action', 'settlement']} />

            <section aria-label={t('leasing.contracts.stats.label')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                <StatCard
                    icon={BanknoteIcon}
                    label={t('leasing.contracts.columns.monthly')}
                    value={formatCurrency(contract.monthlyValue, currency)}
                    detail={t('leasing.paymentsAYear', { count: contract.paymentsPerYear })}
                />
                <StatCard
                    icon={WalletIcon}
                    tone={totals.invoiced - totals.paid > 0 ? 'warning' : 'success'}
                    label={t('leasing.contracts.show.balance')}
                    value={formatMoney(totals.invoiced - totals.paid, currency)}
                    detail={t('leasing.contracts.show.balanceDetail', { invoiced: formatCurrency(totals.invoiced, currency), paid: formatCurrency(totals.paid, currency) })}
                />
                <StatCard
                    icon={UsersIcon}
                    label={t('leasing.contracts.show.people')}
                    value={formatNumber(contract.people)}
                    meter={contract.people > 0 ? Math.min(100, (occupants.length / contract.people) * 100) : undefined}
                    detail={
                        sleeps > 0
                            ? t('leasing.contracts.show.peopleDetail', { added: formatNumber(occupants.length), sleeps: formatNumber(sleeps) })
                            : t('leasing.contracts.show.peopleAdded', { added: formatNumber(occupants.length) })
                    }
                />
                <StatCard
                    icon={CalendarClockIcon}
                    tone={contract.status === 'active' && contract.daysLeft <= 60 ? 'warning' : 'primary'}
                    label={t('leasing.contracts.show.term')}
                    value={contract.status === 'active' ? t('leasing.common.daysLeft', { count: contract.daysLeft }) : t(`leasing.status.contract.${contract.status}`)}
                    detail={t('leasing.contracts.show.endsOn', { date: formatDate(contract.endDate) })}
                />
            </section>

            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem] 2xl:grid-cols-[minmax(0,1fr)_24rem]">
                <div className="flex min-w-0 flex-col gap-6">
                    <SectionCard title={t('leasing.holdings.title')} description={t('leasing.holdings.contractDescription')}>
                        <PropertyHoldings lines={lines} currency={currency} />
                    </SectionCard>

                    <SectionCard
                        title={t('leasing.cheques.schedule.title')}
                        description={t('leasing.cheques.schedule.description.received')}
                        flush
                        action={
                            can.edit && cheques.length > 0 ? (
                                <Button variant="outline" size="sm" nativeButton={false} render={<Link href={route('contracts.edit', contract.id)} />}>
                                    <PencilIcon data-icon="inline-start" />
                                    {t('leasing.cheques.actions.record')}
                                </Button>
                            ) : null
                        }
                    >
                        {cheques.length === 0 ? (
                            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-5 lg:px-6">
                                <p className="max-w-xl text-sm text-muted-foreground">{t('leasing.cheques.schedule.setUpDescription')}</p>
                                {can.scheduleCheques && (
                                    <PostButton href={route('contracts.cheques.store', contract.id)} icon={WalletCardsIcon}>
                                        {t('leasing.cheques.schedule.setUp')}
                                    </PostButton>
                                )}
                            </div>
                        ) : (
                            <>
                                <div className="grid grid-cols-2 gap-2.5 border-b px-4 py-4 sm:grid-cols-4 sm:px-5 lg:grid-cols-7 lg:px-6">
                                    <ChequeFigure
                                        label={t('leasing.cheques.schedule.approved')}
                                        value={`${formatNumber(chequeStats.approved)} / ${formatNumber(chequeStats.expected)}`}
                                        tone={chequeStats.approved === chequeStats.expected ? 'success' : 'muted'}
                                    />
                                    <ChequeFigure label={t('leasing.cheques.status.cleared')} value={formatCurrency(chequeStats.cleared, currency)} tone="success" />
                                    <ChequeFigure label={t('leasing.cheques.status.pending_received')} value={formatNumber(chequeStats.pending)} tone="muted" />
                                    <ChequeFigure label={t('leasing.cheques.status.received')} value={formatNumber(chequeStats.collected)} tone="muted" />
                                    <ChequeFigure label={t('leasing.cheques.status.deposited')} value={formatNumber(chequeStats.submitted)} tone="muted" />
                                    <ChequeFigure label={t('leasing.cheques.status.overdue_received')} value={formatNumber(chequeStats.overdue)} tone={chequeStats.overdue > 0 ? 'danger' : 'muted'} />
                                    <ChequeFigure label={t('leasing.cheques.stats.bounced')} value={formatNumber(chequeStats.bounced)} tone={chequeStats.bounced > 0 ? 'danger' : 'muted'} />
                                </div>
                                <ChequeSchedule cheques={cheques} currency={currency} statuses={chequeStatuses} banks={banks} />
                            </>
                        )}
                    </SectionCard>

                    <SectionCard title={t('leasing.contracts.form.lines.title')} description={t('leasing.contracts.show.linesDescription')} flush>
                        <DataTable
                            rows={lines}
                            columns={[
                                {
                                    id: 'unit',
                                    header: t('leasing.contracts.show.columns.unit'),
                                    className: 'min-w-48 whitespace-normal',
                                    cell: (line) => (
                                        <div className="flex flex-col">
                                            <span className="font-medium">{lineLabel(line)}</span>
                                            <span className="text-xs text-muted-foreground" dir="auto">
                                                {line.property.name}
                                                {line.description && ` · ${line.description}`}
                                            </span>
                                        </div>
                                    ),
                                },
                                {
                                    id: 'rate',
                                    header: t('leasing.contracts.show.columns.rate'),
                                    align: 'end',
                                    cell: (line) => (
                                        <div className="flex flex-col items-end">
                                            <span className="font-medium tabular-nums">{formatMoney(line.monthlyRate, currency)}</span>
                                            {line.vatRate > 0 && (
                                                <span className="text-xs text-muted-foreground tabular-nums">{t('leasing.contracts.show.plusVat', { rate: line.vatRate })}</span>
                                            )}
                                        </div>
                                    ),
                                },
                                {
                                    id: 'sleeps',
                                    header: t('leasing.contracts.show.columns.sleeps'),
                                    cell: (line) =>
                                        line.capacity > 0 ? (
                                            <span className="text-sm tabular-nums">{t('leasing.contracts.show.sleeps', { count: line.capacity })}</span>
                                        ) : (
                                            <span className="text-sm text-muted-foreground">—</span>
                                        ),
                                },
                            ]}
                        />
                    </SectionCard>

                    <AgreementOccupants occupants={occupants} people={contract.people} canAdd={can.addOccupants} canTakeOff={can.takeOffOccupants} agreement={`contract:${contract.id}`} />

                    <SectionCard title={t('leasing.invoices.title')} description={t('leasing.contracts.show.invoicesDescription')} flush>
                        {invoices.length === 0 ? (
                            <p className="px-4 py-5 text-sm text-muted-foreground sm:px-5 lg:px-6">{t('leasing.contracts.show.noInvoices')}</p>
                        ) : (
                            <DataTable
                                rows={invoices}
                                columns={[
                                    {
                                        id: 'number',
                                        header: t('leasing.invoices.columns.invoice'),
                                        cell: (invoice) => (
                                            <Link href={route('invoices.show', invoice.id)} className="font-medium underline-offset-4 hover:text-brand-ink hover:underline">
                                                {invoice.number}
                                            </Link>
                                        ),
                                    },
                                    { id: 'period', header: t('leasing.invoices.columns.period'), cell: (invoice) => <span className="text-sm">{period(invoice.periodStart, invoice.periodEnd)}</span> },
                                    { id: 'due', header: t('leasing.invoices.columns.due'), cell: (invoice) => <span className="text-sm tabular-nums">{formatDate(invoice.dueDate)}</span> },
                                    { id: 'total', header: t('leasing.invoices.columns.total'), align: 'end', cell: (invoice) => <span className="tabular-nums">{formatMoney(invoice.total, currency)}</span> },
                                    { id: 'status', header: t('leasing.common.status'), cell: (invoice) => <InvoiceStatusBadge status={invoice.status} isOverdue={invoice.isOverdue} /> },
                                ]}
                            />
                        )}
                    </SectionCard>

                    <SectionCard title={t('leasing.contracts.form.documents.title')} description={t('leasing.contracts.show.documentsDescription')}>
                        {documents.length > 0 ? (
                            <DocumentsOnFile documents={documents} />
                        ) : (
                            <p className="text-sm text-muted-foreground">{t('leasing.contracts.form.documents.empty')}</p>
                        )}
                    </SectionCard>
                </div>

                <div className="flex flex-col gap-6">
                    <ContractNoticeCard contract={contract} />

                    <DepositCard
                        deposit={contract.deposit}
                        description={[contract.number, contract.client.name].filter(Boolean).join(' · ')}
                        currency={currency}
                        tenant={contract.client.name}
                    />

                    <VatCard vat={contract.vat} currency={currency} />

                    <AgreementMoneyCard commission={contract.commission} description={[contract.number, contract.client.name].filter(Boolean).join(' · ')} currency={currency} />

                    <SectionCard title={t('leasing.contracts.show.details')}>
                        <DetailList
                            columns={1}
                            rows={[
                                { label: t('leasing.contracts.form.fields.paymentsPerYear'), value: t('leasing.paymentsAYear', { count: contract.paymentsPerYear }) },
                                { label: t('leasing.contracts.form.fields.paymentTerms'), value: t('leasing.common.days', { count: contract.paymentTermsDays }) },
                                { label: t('leasing.common.ejariNumber'), value: contract.ejariNumber },
                                { label: t('leasing.contracts.form.fields.signedOn'), value: contract.signedOn && formatDate(contract.signedOn) },
                                ...(contract.terminatedOn
                                    ? [
                                          { label: t('leasing.contracts.show.terminatedOn'), value: formatDate(contract.terminatedOn) },
                                          { label: t('leasing.contracts.terminate.reason'), value: contract.terminationReason },
                                      ]
                                    : []),
                                {
                                    label: t('leasing.contracts.show.renewedFrom'),
                                    value: contract.renewedFrom && (
                                        <Link href={route('contracts.show', contract.renewedFrom.id)} className="underline-offset-4 hover:text-brand-ink hover:underline">
                                            {contract.renewedFrom.number}
                                        </Link>
                                    ),
                                },
                                {
                                    label: t('leasing.contracts.show.renewedBy'),
                                    value: contract.renewal && (
                                        <Link href={route('contracts.show', contract.renewal.id)} className="underline-offset-4 hover:text-brand-ink hover:underline">
                                            {contract.renewal.number}
                                        </Link>
                                    ),
                                },
                            ]}
                        />
                    </SectionCard>

                    {contract.notes && (
                        <SectionCard title={t('leasing.common.notes')}>
                            <p dir="auto" className="text-sm leading-relaxed whitespace-pre-line">{contract.notes}</p>
                        </SectionCard>
                    )}
                </div>
            </div>

            {isTerminating && <TerminateDialog contract={contract} open onOpenChange={(open) => !open && setIsTerminating(false)} />}
        </DashboardLayout>
    );
}
