import { BillStatusBadge } from '@/Components/FinanceBadges';
import { ToneBadge } from '@/Components/LeasingBadges';
import { useUnitLabel } from '@/Components/MaintenanceBadges';
import { Button } from '@/components/ui/button';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import PayBillDialog from '@/Pages/MaintenanceBills/Partials/PayBillDialog';
import { Link } from '@inertiajs/react';
import { CircleDashedIcon, HandCoinsIcon, StampIcon, WrenchIcon } from 'lucide-react';
import { useState } from 'react';
import { HandoverBadge } from './CashHandover';

/**
 * An unpaid bill: what it cost, and a button to pay it with its proof.
 */
function PayBill({ bill, currency, methods }) {
    const { t, formatCurrency } = useTranslation();
    const [isPaying, setPaying] = useState(false);

    return (
        <div className="flex items-center gap-3 md:justify-end">
            {bill.amount !== null && <span className="font-heading text-[0.9375rem] font-bold tabular-nums">{formatCurrency(bill.amount, currency)}</span>}
            <Button variant="brand" size="sm" onClick={() => setPaying(true)} aria-label={t('propertyPayments.bills.payLabel', { number: bill.number })}>
                <HandCoinsIcon data-icon="inline-start" />
                {t('propertyPayments.bills.pay')}
            </Button>
            {isPaying && <PayBillDialog bill={bill} currency={currency} paymentMethods={methods} open onOpenChange={(open) => !open && setPaying(false)} />}
        </div>
    );
}

/**
 * A paid bill: what it cost, when and how it was paid, and its voucher.
 */
function PaidBill({ bill, currency }) {
    const { t, formatCurrency, formatDate } = useTranslation();

    return (
        <div className="flex flex-col gap-0.5 md:items-end">
            <span className="font-heading text-[0.9375rem] font-bold text-success tabular-nums">{formatCurrency(bill.amount, currency)}</span>
            <span className="text-xs text-muted-foreground">
                {[t('propertyPayments.bills.paidOn', { date: formatDate(bill.paidOn), method: t(`leasing.methods.${bill.paymentMethod}`) }), bill.paymentReference]
                    .filter(Boolean)
                    .join(' · ')}
            </span>
            {bill.voucherNumber && (
                <Link
                    href={route('maintenance-bills.voucher', bill.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-brand-ink underline-offset-4 hover:underline"
                >
                    <StampIcon aria-hidden="true" className="size-3.5" />
                    {t('propertyPayments.bills.voucher', { number: bill.voucherNumber })}
                </Link>
            )}
        </div>
    );
}

/**
 * Maintenance work done here that the company pays for: bills still
 * unpaid or not costed yet, each paid from its row with the amount, how,
 * the invoice and a photo as proof, and bills paid, with their voucher. Bills the
 * camp boss paid in cash say whether they are settled with an admin when
 * `showHandover` is set. Nothing is shown when there are no bills.
 */
export default function MaintenanceBillsPanel({ bills, currency, methods, showHandover = false }) {
    const { t, formatDate } = useTranslation();
    const can = useCan();
    const unitLabel = useUnitLabel();

    if (bills.length === 0) {
        return null;
    }

    return (
        <ul className="flex flex-col divide-y border-t">
            {bills.map((bill) => {
                const detail = [
                    unitLabel(bill),
                    bill.vendor ?? t('finance.bills.noVendor'),
                    bill.completedOn ? t('finance.bills.finishedOn', { date: formatDate(bill.completedOn) }) : null,
                    showHandover && bill.handedOverOn && t('propertyPayments.receipts.confirmedBy', { name: bill.handedOverTo ?? '—', date: formatDate(bill.handedOverOn) }),
                ]
                    .filter(Boolean)
                    .join(' · ');

                return (
                    <li key={bill.id} className="flex flex-col gap-3 px-4 py-4 sm:px-6 md:flex-row md:items-center md:gap-4">
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                            <span
                                className={cn(
                                    'flex size-10 shrink-0 items-center justify-center rounded-xl',
                                    bill.isPaid ? 'bg-success/12 text-success' : 'bg-gold/20 text-gold-ink',
                                )}
                            >
                                <WrenchIcon aria-hidden="true" className="size-5" />
                            </span>
                            <div className="flex min-w-0 flex-col gap-1">
                                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                                    <Link
                                        href={route('maintenance.show', bill.id)}
                                        dir="auto"
                                        className="min-w-0 truncate font-heading text-base font-bold underline-offset-4 hover:text-brand-ink hover:underline"
                                    >
                                        {bill.title}
                                    </Link>
                                    <span className="rounded-md bg-brand-cyan/10 px-1.5 py-px font-mono text-[0.6875rem] font-semibold whitespace-nowrap text-brand-ink">
                                        {bill.number}
                                    </span>
                                    {bill.amount === null ? (
                                        <ToneBadge tone="muted" icon={CircleDashedIcon}>
                                            {t('propertyPayments.bills.noCost')}
                                        </ToneBadge>
                                    ) : (
                                        <BillStatusBadge isPaid={bill.isPaid} />
                                    )}
                                    {showHandover && bill.isPaid && <HandoverBadge item={bill} spent />}
                                </span>
                                <span dir="auto" className="line-clamp-2 text-xs text-muted-foreground sm:truncate">
                                    {detail}
                                </span>
                            </div>
                        </div>
                        <div className="md:shrink-0">
                            {bill.isPaid ? <PaidBill bill={bill} currency={currency} /> : can('maintenance_bills.pay') && <PayBill bill={bill} currency={currency} methods={methods} />}
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}
