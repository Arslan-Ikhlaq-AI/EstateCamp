import ActionDialog from '@/Components/ActionDialog';
import DataTable from '@/Components/DataTable';
import { METHOD_ICONS } from '@/Components/FinanceBadges';
import { ToneBadge } from '@/Components/LeasingBadges';
import Money, { MoneyText } from '@/Components/Money';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useTranslation } from '@/hooks/use-translation';
import { Link, router, useForm } from '@inertiajs/react';
import { CircleCheckIcon, ClockIcon, DownloadIcon, ExternalLinkIcon, ImageIcon, Undo2Icon } from 'lucide-react';
import { useState } from 'react';
import { HandoverBadge } from './CashHandover';

/**
 * A dash for an empty cell.
 */
const Blank = () => <span className="text-muted-foreground">—</span>;

/**
 * Where money paid into the bank stands: an admin has found it in the
 * account, or not yet.
 */
function BankBadge({ receipt }) {
    const { t, formatDate } = useTranslation();

    return receipt.awaitsVerification ? (
        <ToneBadge tone="warning" icon={ClockIcon}>
            {t('propertyPayments.verify.notVerified')}
        </ToneBadge>
    ) : (
        <span title={receipt.verifiedOn ? t('propertyPayments.receipts.confirmedBy', { name: receipt.verifiedBy ?? '—', date: formatDate(receipt.verifiedOn) }) : undefined}>
            <ToneBadge tone="success" icon={CircleCheckIcon}>
                {t('propertyPayments.verify.verified')}
            </ToneBadge>
        </span>
    );
}

/**
 * The photo proving a payment was made (the cash receipt or the transfer
 * screenshot), with its reference and note, to look at or download.
 */
function ProofDialog({ receipt, currency, onOpenChange }) {
    const { t, formatDate } = useTranslation();

    return (
        <Dialog open onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>{t('propertyPayments.receipts.proof.title', { number: receipt.number })}</DialogTitle>
                    <DialogDescription>
                        <MoneyText
                            whole
                            currency={currency}
                            text={(money) =>
                                [receipt.rental?.tenant?.name, formatDate(receipt.paidOn), money(receipt.amount), t(`leasing.methods.${receipt.method}`)].filter(Boolean).join(' · ')
                            }
                        />
                    </DialogDescription>
                </DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                    <a href={route('rental-payments.proof', { rentalPayment: receipt.id, download: 1 })} download className={buttonVariants({ size: 'sm' })}>
                        <DownloadIcon />
                        {t('propertyPayments.receipts.proof.download')}
                    </a>
                    <a href={receipt.proofImageUrl} target="_blank" rel="noreferrer" className={buttonVariants({ size: 'sm', variant: 'outline' })}>
                        <ExternalLinkIcon />
                        {t('propertyPayments.receipts.proof.open')}
                    </a>
                </div>
                {(receipt.reference || receipt.notes) && (
                    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[0.8125rem]">
                        {receipt.reference && (
                            <>
                                <dt className="text-muted-foreground">{t('propertyPayments.receipts.proof.reference')}</dt>
                                <dd className="font-mono">{receipt.reference}</dd>
                            </>
                        )}
                        {receipt.notes && (
                            <>
                                <dt className="text-muted-foreground">{t('propertyPayments.receipts.proof.notes')}</dt>
                                <dd dir="auto" className="whitespace-pre-line">
                                    {receipt.notes}
                                </dd>
                            </>
                        )}
                    </dl>
                )}
                <a href={receipt.proofImageUrl} target="_blank" rel="noreferrer" className="overflow-hidden rounded-xl bg-muted ring-1 ring-foreground/10">
                    <img src={receipt.proofImageUrl} alt={t('propertyPayments.receipts.proof.title', { number: receipt.number })} className="max-h-[60vh] w-full object-contain" />
                </a>
            </DialogContent>
        </Dialog>
    );
}

/**
 * For an admin: approve a bank payment once it is found in the account,
 * or send it back to the camp boss, with an optional reason, which voids
 * it so the rental owes it again. An approved one can still be sent back.
 */
function BankCheck({ receipt, currency }) {
    const { t } = useTranslation();
    const [isSendingBack, setIsSendingBack] = useState(false);
    const [isApproving, setIsApproving] = useState(false);
    const form = useForm({ reason: '' });
    const approve = () =>
        router.post(
            route('rental-payments.verify', receipt.id),
            {},
            { preserveScroll: true, onStart: () => setIsApproving(true), onFinish: () => setIsApproving(false) },
        );
    const sendBack = () =>
        form.post(route('rental-payments.send-back', receipt.id), {
            preserveScroll: true,
            onSuccess: () => {
                setIsSendingBack(false);
                form.reset();
            },
        });

    return (
        <div className="flex items-center justify-end gap-1.5">
            {receipt.awaitsVerification && (
                <Button size="xs" variant="brand" onClick={approve} disabled={isApproving}>
                    <CircleCheckIcon data-icon="inline-start" />
                    {t('propertyPayments.verify.approve')}
                </Button>
            )}
            <Button size="xs" variant="outline" onClick={() => setIsSendingBack(true)}>
                <Undo2Icon data-icon="inline-start" />
                {t('propertyPayments.verify.sendBack')}
            </Button>
            <ActionDialog
                open={isSendingBack}
                onOpenChange={setIsSendingBack}
                title={t('propertyPayments.verify.sendBackTitle', { number: receipt.number })}
                description={<MoneyText whole currency={currency} text={(money) => t('propertyPayments.verify.sendBackDescription', { amount: money(receipt.amount) })} />}
                submitLabel={t('propertyPayments.verify.sendBack')}
                onSubmit={sendBack}
                processing={form.processing}
                destructive
            >
                <Field data-invalid={form.errors.reason ? true : undefined}>
                    <FieldLabel htmlFor={`send-back-${receipt.id}`}>{t('propertyPayments.verify.reason')}</FieldLabel>
                    <Input
                        id={`send-back-${receipt.id}`}
                        value={form.data.reason}
                        onChange={(event) => form.setData('reason', event.target.value)}
                        placeholder={t('propertyPayments.verify.reasonPlaceholder')}
                        maxLength={255}
                        aria-invalid={form.errors.reason ? true : undefined}
                    />
                    <FieldError>{form.errors.reason}</FieldError>
                </Field>
            </ActionDialog>
        </div>
    );
}

/**
 * For an admin: receive the cash an area manager took and still holds,
 * on its own row, after a check of who hands over how much.
 */
function AreaManagerHandOver({ receipt, currency }) {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const form = useForm({});
    const receive = () => form.post(route('rental-payments.hand-over', receipt.id), { preserveScroll: true, onSuccess: () => setIsOpen(false) });

    return (
        <>
            <Button size="xs" variant="brand" onClick={() => setIsOpen(true)}>
                <CircleCheckIcon data-icon="inline-start" />
                {t('propertyPayments.receipts.receiveCash')}
            </Button>
            <ActionDialog
                open={isOpen}
                onOpenChange={setIsOpen}
                title={t('propertyPayments.receipts.receiveCashTitle', { number: receipt.number })}
                description={
                    <MoneyText
                        whole
                        currency={currency}
                        text={(money) =>
                            t('propertyPayments.receipts.receiveCashDescription', {
                                amount: money(receipt.amount),
                                name: receipt.receivedBy ?? t('propertyPayments.receipts.theAreaManager'),
                            })
                        }
                    />
                }
                submitLabel={t('propertyPayments.receipts.receiveCash')}
                onSubmit={receive}
                processing={form.processing}
            >
                {form.errors.receipt && <p className="text-sm text-destructive">{form.errors.receipt}</p>}
            </ActionDialog>
        </>
    );
}

/**
 * Money short-term tenants paid, latest first, laid out like a
 * spreadsheet: the day, the receipt, who paid under which rental, what
 * for, who took it and the amount, with a total underneath. The way of
 * paying shows only when the receipts differ in it. Cash receipts
 * (`showHandover`) also say whether the money has reached the company or
 * is still with the camp boss or an area manager, and an admin
 * (`canHandOver`) receives an area manager's cash on its row;
 * bank payments (`showBank`) whether an admin has found them in the
 * account, with Approve and Send back for an admin (`canCheck`). A
 * receipt with a photo of its proof has a photo icon by its number,
 * opening the photo to look at or download.
 * `empty` is what to say when there are none.
 */
export default function RentalReceipts({ receipts, currency, showHandover = false, showBank = false, canCheck = false, canHandOver = false, empty }) {
    const { t, formatDate } = useTranslation();
    const [proofOf, setProofOf] = useState(null);

    if (receipts.length === 0) {
        return <p className="border-t px-4 py-6 text-center text-[0.8125rem] text-muted-foreground sm:px-6">{empty}</p>;
    }

    const showsMethod = new Set(receipts.map((receipt) => receipt.method)).size > 1;
    const showsHandOver = showHandover && canHandOver && receipts.some((receipt) => receipt.withAreaManager);
    const total = Math.round(receipts.reduce((sum, receipt) => sum + receipt.amount, 0) * 100) / 100;

    const columns = [
        {
            id: 'date',
            header: t('propertyPayments.sheet.date'),
            cell: (receipt) => <span className="font-medium tabular-nums">{formatDate(receipt.paidOn)}</span>,
        },
        {
            id: 'receipt',
            header: t('propertyPayments.sheet.receipt'),
            cell: (receipt) => (
                <span className="flex items-center gap-1.5">
                    <Link
                        href={route('rental-payments.show', receipt.id)}
                        className="font-mono text-[0.8125rem] text-brand-ink underline-offset-4 hover:underline"
                    >
                        {receipt.number}
                    </Link>
                    {receipt.proofImageUrl && (
                        <button
                            type="button"
                            onClick={() => setProofOf(receipt)}
                            aria-label={t('propertyPayments.receipts.proof.viewOf', { number: receipt.number })}
                            title={t('propertyPayments.receipts.proof.view')}
                            className="rounded text-muted-foreground transition hover:text-brand-ink focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                        >
                            <ImageIcon className="size-3.5" />
                        </button>
                    )}
                </span>
            ),
        },
        {
            id: 'from',
            header: t('propertyPayments.sheet.from'),
            cell: (receipt) =>
                receipt.rental?.tenant?.name ? (
                    <span dir="auto" title={receipt.rental.tenant.name} className="block max-w-60 truncate">
                        {receipt.rental.tenant.name}
                    </span>
                ) : (
                    <Blank />
                ),
        },
        {
            id: 'rental',
            header: t('propertyPayments.sheet.rental'),
            cell: (receipt) =>
                receipt.rental ? (
                    <Link href={route('rentals.show', receipt.rental.id)} className="font-medium underline-offset-4 hover:text-brand-ink hover:underline">
                        {receipt.rental.number}
                    </Link>
                ) : (
                    <Blank />
                ),
        },
        {
            id: 'for',
            header: t('propertyPayments.sheet.for'),
            cell: (receipt) => t(`finance.receipts.purposes.${receipt.purpose}`),
        },
        ...(showsMethod
            ? [
                  {
                      id: 'method',
                      header: t('propertyPayments.sheet.method'),
                      cell: (receipt) => {
                          const Icon = METHOD_ICONS[receipt.method];

                          return (
                              <span className="inline-flex items-center gap-1.5">
                                  {Icon && <Icon aria-hidden="true" className="size-3.5 text-muted-foreground" />}
                                  {t(`leasing.methods.${receipt.method}`)}
                              </span>
                          );
                      },
                  },
              ]
            : []),
        {
            id: 'takenBy',
            header: t('propertyPayments.sheet.takenBy'),
            cell: (receipt) => (receipt.receivedBy ? <span className="text-foreground/80">{receipt.receivedBy}</span> : <Blank />),
        },
        ...(showHandover
            ? [
                  {
                      id: 'handover',
                      header: t('propertyPayments.sheet.status'),
                      cell: (receipt) => (
                          <span
                              title={
                                  receipt.handedOverOn
                                      ? t('propertyPayments.receipts.confirmedBy', { name: receipt.handedOverTo ?? '—', date: formatDate(receipt.handedOverOn) })
                                      : undefined
                              }
                          >
                              <HandoverBadge item={receipt} />
                          </span>
                      ),
                  },
              ]
            : []),
        ...(showBank
            ? [
                  {
                      id: 'bank',
                      header: t('propertyPayments.sheet.status'),
                      cell: (receipt) => <BankBadge receipt={receipt} />,
                  },
              ]
            : []),
        {
            id: 'amount',
            header: t('propertyPayments.sheet.amount'),
            align: 'end',
            cell: (receipt) => <span className="font-semibold tabular-nums"><Money value={receipt.amount} currency={currency} /></span>,
        },
        ...(showsHandOver
            ? [
                  {
                      id: 'handOver',
                      header: t('propertyPayments.receipts.handOverColumn'),
                      align: 'end',
                      className: 'py-1',
                      cell: (receipt) => receipt.withAreaManager && <AreaManagerHandOver receipt={receipt} currency={currency} />,
                  },
              ]
            : []),
        ...(canCheck
            ? [
                  {
                      id: 'check',
                      header: t('propertyPayments.verify.column'),
                      align: 'end',
                      className: 'py-1',
                      cell: (receipt) => receipt.status !== 'void' && <BankCheck receipt={receipt} currency={currency} />,
                  },
              ]
            : []),
    ];

    return (
        <div className="border-t">
            <DataTable
                columns={columns}
                rows={receipts}
                variant="sheet"
                totals={{
                    date: (
                        <span className="flex items-baseline gap-1.5">
                            {t('propertyPayments.sheet.total')}
                            <span className="text-xs font-normal text-muted-foreground">{t('propertyPayments.figures.receipts', { count: receipts.length })}</span>
                        </span>
                    ),
                    amount: <span className="tabular-nums"><Money value={total} currency={currency} /></span>,
                }}
            />
            {proofOf && <ProofDialog receipt={proofOf} currency={currency} onOpenChange={(open) => !open && setProofOf(null)} />}
        </div>
    );
}
