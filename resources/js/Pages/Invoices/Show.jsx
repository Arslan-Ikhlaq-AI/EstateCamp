import ActionDialog from '@/Components/ActionDialog';
import { SectionCard } from '@/Components/DetailCards';
import FlashMessages from '@/Components/FlashMessages';
import { InvoiceStatusBadge, PaymentStatusBadge } from '@/Components/LeasingBadges';
import PageHeader from '@/Components/PageHeader';
import PrintableDocument from '@/Components/PrintableDocument';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useCan } from '@/hooks/use-can';
import { useLeasingFormat } from '@/hooks/use-leasing-format';
import { useTranslation } from '@/hooks/use-translation';
import { downloadDocumentPdf } from '@/lib/document-pdf';
import { Head, Link, useForm } from '@inertiajs/react';
import { BanIcon, FileDownIcon, PrinterIcon, ReceiptIcon } from 'lucide-react';
import { useRef, useState } from 'react';

function VoidDialog({ invoice, open, onOpenChange }) {
    const { t } = useTranslation();
    const form = useForm({});

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('leasing.invoices.void.title', { number: invoice.number })}
            description={t('leasing.invoices.void.description')}
            submitLabel={t('leasing.invoices.void.submit')}
            destructive
            processing={form.processing}
            onSubmit={() => form.post(route('invoices.void', invoice.id), { preserveScroll: true, onSuccess: () => onOpenChange(false) })}
        />
    );
}

function Totals({ rows }) {
    return (
        <dl className="ms-auto flex w-full max-w-xs flex-col gap-1.5 text-sm">
            {rows.map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-4">
                    <dt className={row.strong ? 'font-medium' : 'text-muted-foreground'}>{row.label}</dt>
                    <dd className={row.strong ? 'text-base font-semibold tabular-nums' : 'tabular-nums'}>{row.value}</dd>
                </div>
            ))}
        </dl>
    );
}

export default function Show({ invoice, items, allocations, company, currency }) {
    const { t, formatExactMoney, formatDate, formatNumber } = useTranslation();
    const can = useCan();
    const { period } = useLeasingFormat();
    const [isVoiding, setIsVoiding] = useState(false);
    const isOpen = invoice.status !== 'void' && invoice.balance > 0;
    const isForContract = invoice.kind === 'contract';
    const billTo = invoice.client?.name ?? invoice.billTo;
    const documentTitle = company.tax_registration_number && invoice.vatAmount > 0 ? t('leasing.invoices.show.taxDocumentTitle') : t('leasing.invoices.show.documentTitle');
    const documentRef = useRef(null);
    const [isDownloading, setIsDownloading] = useState(false);
    const [downloadFailed, setDownloadFailed] = useState(false);

    const download = async () => {
        setIsDownloading(true);
        setDownloadFailed(false);

        try {
            await downloadDocumentPdf(documentRef.current, { title: `${documentTitle} ${invoice.number}`, fileName: `${invoice.number}.pdf` });
        } catch {
            setDownloadFailed(true);
        } finally {
            setIsDownloading(false);
        }
    };

    return (
        <DashboardLayout>
            <Head title={invoice.number} />

            <div className="print:hidden">
                <PageHeader
                    breadcrumbs={[{ label: t('nav.payments') }, { label: t('leasing.invoices.title'), href: route('invoices.index') }, { label: invoice.number }]}
                    title={invoice.number}
                    badge={<InvoiceStatusBadge status={invoice.status} isOverdue={invoice.isOverdue} />}
                    description={
                        <span>
                            {invoice.client ? (
                                <Link href={route('clients.show', invoice.client.id)} className="underline-offset-4 hover:text-brand-ink hover:underline" dir="auto">
                                    {invoice.client.name}
                                </Link>
                            ) : (
                                billTo && <span dir="auto">{billTo}</span>
                            )}
                            {billTo && ' · '}
                            {t(`leasing.invoices.kinds.${invoice.kind}`)}
                            {invoice.source && ' · '}
                            {invoice.source?.href ? (
                                <Link href={invoice.source.href} className="underline-offset-4 hover:text-brand-ink hover:underline">
                                    {invoice.source.number}
                                </Link>
                            ) : (
                                invoice.source?.number
                            )}
                        </span>
                    }
                    actions={
                        <>
                            {invoice.canVoid && can('invoices.void') && (
                                <Button variant="outline" onClick={() => setIsVoiding(true)}>
                                    <BanIcon data-icon="inline-start" />
                                    {t('leasing.invoices.void.button')}
                                </Button>
                            )}
                            {isForContract && isOpen && can('payments_received.create') && (
                                <Button variant="outline" nativeButton={false} render={<Link href={route('payments.create', { client: invoice.client.id, invoice: invoice.id })} />}>
                                    <ReceiptIcon data-icon="inline-start" />
                                    {t('leasing.payments.add')}
                                </Button>
                            )}
                            <Button variant="outline" onClick={download} disabled={isDownloading}>
                                {isDownloading ? <Spinner data-icon="inline-start" /> : <FileDownIcon data-icon="inline-start" />}
                                {isDownloading ? t('leasing.invoices.show.downloading') : t('leasing.invoices.show.download')}
                            </Button>
                            <Button onClick={() => window.print()}>
                                <PrinterIcon data-icon="inline-start" />
                                {t('finance.documents.print')}
                            </Button>
                        </>
                    }
                />
            </div>

            <div className="flex flex-col gap-6 print:hidden">
                <FlashMessages errorKeys={['invoice']} />
                {downloadFailed && <p className="max-w-4xl rounded-lg bg-destructive/[0.07] px-4 py-2.5 text-sm text-destructive ring-1 ring-destructive/20">{t('leasing.invoices.show.downloadFailed')}</p>}
            </div>

            <div className="flex max-w-4xl flex-col gap-6 print:max-w-none">
                <div ref={documentRef}>
                    <PrintableDocument company={company} title={documentTitle} number={invoice.number} date={formatDate(invoice.issueDate)} isVoid={invoice.status === 'void'}>
                        <div className="flex flex-col gap-1 text-sm">
                            <span className="text-xs tracking-wide text-muted-foreground uppercase">{t('leasing.invoices.show.billTo')}</span>
                            <span className="text-base font-semibold" dir="auto">{billTo ?? '—'}</span>
                            {invoice.client?.address && <span className="text-muted-foreground">{invoice.client.address}</span>}
                            {invoice.client?.email && <span className="text-muted-foreground">{invoice.client.email}</span>}
                            {invoice.client?.tax_registration_number && (
                                <span className="text-muted-foreground">{t('leasing.invoices.show.trn', { number: invoice.client.tax_registration_number })}</span>
                            )}
                        </div>

                        <dl className="grid grid-cols-2 gap-4 rounded-lg bg-muted/50 p-4 text-sm sm:grid-cols-4 print:bg-transparent print:p-0">
                            {[
                                { label: t('leasing.invoices.show.issued'), value: formatDate(invoice.issueDate) },
                                { label: t('leasing.invoices.columns.due'), value: formatDate(invoice.dueDate) },
                                invoice.hasPeriod
                                    ? { label: t('leasing.invoices.columns.period'), value: period(invoice.periodStart, invoice.periodEnd) }
                                    : { label: t('leasing.common.property'), value: invoice.property?.name ?? '—' },
                                { label: t(`leasing.invoices.kinds.${invoice.kind}`), value: invoice.source?.number ?? '—' },
                            ].map((row) => (
                                <div key={row.label} className="flex flex-col gap-0.5">
                                    <dt className="text-xs text-muted-foreground">{row.label}</dt>
                                    <dd className="font-medium">{row.value}</dd>
                                </div>
                            ))}
                        </dl>

                        <Table>
                            <TableHeader className="bg-muted/40">
                                <TableRow className="hover:bg-transparent">
                                    <TableHead>{t('leasing.invoices.show.description')}</TableHead>
                                    <TableHead className="text-end">{t('leasing.invoices.show.quantity')}</TableHead>
                                    <TableHead className="text-end">{t('leasing.invoices.show.unitPrice')}</TableHead>
                                    <TableHead className="text-end">{t('leasing.invoices.show.vat')}</TableHead>
                                    <TableHead className="text-end">{t('leasing.common.amount')}</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {items.map((item) => (
                                    <TableRow key={item.id}>
                                        <TableCell className="whitespace-normal">{item.description}</TableCell>
                                        <TableCell className="text-end tabular-nums">{formatNumber(item.quantity)}</TableCell>
                                        <TableCell className="text-end tabular-nums">{formatExactMoney(item.unitPrice, currency)}</TableCell>
                                        <TableCell className="text-end tabular-nums">{item.vatRate > 0 ? `${formatNumber(item.vatRate)}%` : '—'}</TableCell>
                                        <TableCell className="text-end font-medium tabular-nums">{formatExactMoney(item.amount, currency)}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>

                        <Separator />

                        <Totals
                            rows={[
                                { label: t('leasing.invoices.show.subtotal'), value: formatExactMoney(invoice.subtotal, currency) },
                                { label: t('leasing.invoices.show.vatTotal'), value: formatExactMoney(invoice.vatAmount, currency) },
                                { label: t('leasing.invoices.columns.total'), value: formatExactMoney(invoice.total, currency), strong: true },
                                { label: t('leasing.invoices.show.paid'), value: formatExactMoney(invoice.amountPaid, currency) },
                                { label: t('leasing.invoices.columns.balance'), value: formatExactMoney(invoice.balance, currency), strong: true },
                            ]}
                        />
                    </PrintableDocument>
                </div>

                {!isForContract && <p className="text-sm text-muted-foreground print:hidden">{t('leasing.invoices.followsSource')}</p>}

                {isForContract && (
                    <SectionCard className="print:hidden" title={t('leasing.invoices.show.payments')} description={t('leasing.invoices.show.paymentsDescription')}>
                        {allocations.length === 0 ? (
                            <p className="text-sm text-muted-foreground">{t('leasing.invoices.show.noPayments')}</p>
                        ) : (
                            <ul className="flex flex-col divide-y">
                                {allocations.map((allocation) => (
                                    <li key={allocation.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                                        <div className="flex flex-col">
                                            <Link href={route('payments.show', allocation.payment.id)} className="text-sm font-medium underline-offset-4 hover:text-brand-ink hover:underline">
                                                {allocation.payment.number}
                                            </Link>
                                            <span className="text-xs text-muted-foreground">
                                                {formatDate(allocation.payment.receivedOn)} · {t(`leasing.methods.${allocation.payment.method}`)}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            {allocation.payment.status !== 'cleared' && <PaymentStatusBadge status={allocation.payment.status} />}
                                            <span className="text-sm font-medium tabular-nums">{formatExactMoney(allocation.amount, currency)}</span>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </SectionCard>
                )}

                {invoice.notes && (
                    <SectionCard title={t('leasing.common.notes')}>
                        <p dir="auto" className="text-sm leading-relaxed whitespace-pre-line">{invoice.notes}</p>
                    </SectionCard>
                )}
            </div>

            {isVoiding && <VoidDialog invoice={invoice} open onOpenChange={(open) => !open && setIsVoiding(false)} />}
        </DashboardLayout>
    );
}
