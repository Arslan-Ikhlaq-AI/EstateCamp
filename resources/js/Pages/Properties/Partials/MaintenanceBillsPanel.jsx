import DataTable from '@/Components/DataTable';
import { BillStatusBadge, METHOD_ICONS } from '@/Components/FinanceBadges';
import { ToneBadge } from '@/Components/LeasingBadges';
import { useUnitLabel } from '@/Components/MaintenanceBadges';
import Money from '@/Components/Money';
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
 * A dash for an empty cell.
 */
const Blank = () => <span className="text-muted-foreground">—</span>;

/**
 * Maintenance work done here that the company pays for, laid out like a
 * spreadsheet: the day, the bill, the work and where, who did it, how it
 * was paid, where it stands and the amount, with the total underneath.
 * A bill still unpaid is paid from its row with the amount, how, the
 * invoice and a photo as proof; a paid one links its voucher. Bills the
 * camp boss paid in cash say whether they are settled with an admin when
 * `showHandover` is set. Nothing is shown when there are no bills.
 */
export default function MaintenanceBillsPanel({ bills, currency, methods, showHandover = false, readOnly = false }) {
    const { t, formatDate } = useTranslation();
    const can = useCan();
    const unitLabel = useUnitLabel();
    const [paying, setPaying] = useState(null);

    if (bills.length === 0) {
        return null;
    }

    const showsMethod = bills.some((bill) => bill.isPaid);
    const total = Math.round(bills.reduce((sum, bill) => sum + (bill.amount ?? 0), 0) * 100) / 100;

    const columns = [
        {
            id: 'date',
            header: t('propertyPayments.sheet.date'),
            cell: (bill) => <span className="font-medium tabular-nums">{formatDate(bill.paidOn ?? bill.completedOn ?? bill.reportedOn)}</span>,
        },
        {
            id: 'number',
            header: t('propertyPayments.sheet.number'),
            cell: (bill) => (
                <Link href={route('maintenance.show', bill.id)} className="font-mono text-[0.8125rem] text-brand-ink underline-offset-4 hover:underline">
                    {bill.number}
                </Link>
            ),
        },
        {
            id: 'work',
            header: t('propertyPayments.sheet.work'),
            cell: (bill) => (
                <span className="flex max-w-64 items-center gap-1.5" title={unitLabel(bill)}>
                    <WrenchIcon aria-hidden="true" className="size-3.5 shrink-0 text-gold-ink" />
                    <span dir="auto" className="truncate font-medium">
                        {bill.title}
                    </span>
                </span>
            ),
        },
        {
            id: 'vendor',
            header: t('propertyPayments.sheet.paidTo'),
            cell: (bill) =>
                bill.vendor ? (
                    <span dir="auto" className="block max-w-48 truncate text-foreground/80">
                        {bill.vendor}
                    </span>
                ) : (
                    <Blank />
                ),
        },
        ...(showsMethod
            ? [
                  {
                      id: 'method',
                      header: t('propertyPayments.sheet.method'),
                      cell: (bill) => {
                          if (!bill.isPaid || !bill.paymentMethod) {
                              return <Blank />;
                          }

                          const Icon = METHOD_ICONS[bill.paymentMethod];

                          return (
                              <span className="inline-flex items-center gap-1.5" title={bill.paymentReference ?? undefined}>
                                  {Icon && <Icon aria-hidden="true" className="size-3.5 text-muted-foreground" />}
                                  {t(`leasing.methods.${bill.paymentMethod}`)}
                              </span>
                          );
                      },
                  },
              ]
            : []),
        {
            id: 'status',
            header: t('propertyPayments.sheet.status'),
            cell: (bill) => (
                <span
                    className="flex items-center gap-1.5"
                    title={
                        showHandover && bill.handedOverOn
                            ? t('propertyPayments.receipts.confirmedBy', { name: bill.handedOverTo ?? '—', date: formatDate(bill.handedOverOn) })
                            : undefined
                    }
                >
                    {bill.amount === null ? (
                        <ToneBadge tone="muted" icon={CircleDashedIcon}>
                            {t('propertyPayments.bills.noCost')}
                        </ToneBadge>
                    ) : showHandover && bill.isPaid ? (
                        <HandoverBadge item={bill} spent />
                    ) : (
                        <BillStatusBadge isPaid={bill.isPaid} />
                    )}
                </span>
            ),
        },
        {
            id: 'amount',
            header: t('propertyPayments.sheet.amount'),
            align: 'end',
            cell: (bill) =>
                bill.amount === null ? (
                    <Blank />
                ) : (
                    <span className={cn('font-semibold tabular-nums', bill.isPaid ? 'text-foreground' : 'text-gold-ink')}><Money value={bill.amount} currency={currency} /></span>
                ),
        },
        {
            id: 'action',
            header: '',
            align: 'end',
            className: 'py-1',
            cell: (bill) => {
                if (bill.isPaid) {
                    return (
                        bill.voucherNumber && (
                            <Link
                                href={route('maintenance-bills.voucher', bill.id)}
                                className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap text-brand-ink underline-offset-4 hover:underline"
                            >
                                <StampIcon aria-hidden="true" className="size-3.5" />
                                {t('propertyPayments.bills.voucher', { number: bill.voucherNumber })}
                            </Link>
                        )
                    );
                }

                return (
                    !readOnly &&
                    can('maintenance_bills.pay') && (
                        <Button size="xs" variant="brand" onClick={() => setPaying(bill)} aria-label={t('propertyPayments.bills.payLabel', { number: bill.number })}>
                            <HandCoinsIcon data-icon="inline-start" />
                            {t('propertyPayments.bills.pay')}
                        </Button>
                    )
                );
            },
        },
    ];

    return (
        <div className="border-t">
            <DataTable
                columns={columns}
                rows={bills}
                variant="sheet"
                totals={{
                    date: (
                        <span className="flex items-baseline gap-1.5">
                            {t('propertyPayments.sheet.total')}
                            <span className="text-xs font-normal text-muted-foreground">{t('propertyPayments.figures.bills', { count: bills.length })}</span>
                        </span>
                    ),
                    amount: <span className="tabular-nums"><Money value={total} currency={currency} /></span>,
                }}
            />
            {paying && <PayBillDialog bill={paying} currency={currency} paymentMethods={methods} open onOpenChange={(open) => !open && setPaying(null)} />}
        </div>
    );
}
