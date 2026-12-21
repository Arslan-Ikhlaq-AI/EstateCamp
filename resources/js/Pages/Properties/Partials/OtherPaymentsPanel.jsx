import ActionDialog from '@/Components/ActionDialog';
import DataTable from '@/Components/DataTable';
import { EXPENSE_TYPE_ICONS, METHOD_ICONS, OtherPaymentStatusBadge } from '@/Components/FinanceBadges';
import { SelectField, TextField } from '@/Components/FormFields';
import Money, { MoneyText } from '@/Components/Money';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { FieldGroup } from '@/components/ui/field';
import { todayIso } from '@/hooks/use-leasing-format';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link, router, useForm } from '@inertiajs/react';
import { BanIcon, CircleCheckIcon, ExternalLinkIcon, MoreHorizontalIcon, PencilIcon, ReceiptIcon, RotateCcwIcon } from 'lucide-react';
import { useState } from 'react';
import { HandoverBadge } from './CashHandover';

/**
 * Mark a payment paid: the day and how. It counts as money out from then.
 */
function PayDialog({ payment, currency, methods, open, onOpenChange }) {
    const { t } = useTranslation();
    const form = useForm({ status: 'paid', date: todayIso(), method: methods.includes(payment.method) ? payment.method : methods[0] });
    const { data, setData, errors, processing } = form;

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('finance.otherPayments.pay.title', { number: payment.number })}
            description={<MoneyText currency={currency} text={(money) => t('finance.otherPayments.pay.description', { amount: money(payment.amount), name: payment.paidTo })} />}
            submitLabel={t('finance.otherPayments.pay.submit')}
            processing={processing}
            onSubmit={() => form.post(route('other-payments.status', payment.id), { preserveScroll: true, onSuccess: () => onOpenChange(false) })}
        >
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
                {errors.status && <p className="text-[0.8125rem] text-destructive sm:col-span-2">{errors.status}</p>}
                <TextField
                    id="other-payment-paid-on"
                    type="date"
                    label={t('finance.otherPayments.form.fields.paidOn')}
                    value={data.date}
                    max={todayIso()}
                    onChange={(value) => setData('date', value)}
                    error={errors.date}
                />
                <SelectField
                    id="other-payment-method"
                    label={t('finance.otherPayments.form.fields.method')}
                    value={data.method}
                    onChange={(value) => setData('method', value)}
                    items={methods.map((method) => ({ value: method, label: t(`leasing.methods.${method}`) }))}
                    error={errors.method}
                />
            </FieldGroup>
        </ActionDialog>
    );
}

function CancelDialog({ payment, open, onOpenChange }) {
    const { t } = useTranslation();
    const form = useForm({ status: 'cancelled' });

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('finance.otherPayments.cancel.title', { number: payment.number })}
            description={t('finance.otherPayments.cancel.description')}
            submitLabel={t('finance.otherPayments.cancel.submit')}
            destructive
            processing={form.processing}
            onSubmit={() => form.post(route('other-payments.status', payment.id), { preserveScroll: true, onSuccess: () => onOpenChange(false) })}
        />
    );
}

function PaymentActions({ payment, onOpen, readOnly = false }) {
    const { t } = useTranslation();
    const can = useCan();
    const canEdit = !readOnly && can('other_payments.edit');
    const reopen = () => router.post(route('other-payments.status', payment.id), { status: 'pending' }, { preserveScroll: true });

    if (!canEdit && !payment.receiptUrl) {
        return null;
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                render={
                    <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={t('finance.otherPayments.actions.menu', { number: payment.number })}
                        className="text-muted-foreground hover:text-foreground data-popup-open:bg-muted data-popup-open:text-foreground"
                    />
                }
            >
                <MoreHorizontalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuGroup>
                    <DropdownMenuLabel className="truncate">{payment.number}</DropdownMenuLabel>
                    {canEdit && payment.status !== 'paid' && (
                        <DropdownMenuItem onClick={() => onOpen('pay')}>
                            <CircleCheckIcon />
                            {t('finance.otherPayments.actions.pay')}
                        </DropdownMenuItem>
                    )}
                    {canEdit && payment.status !== 'pending' && (
                        <DropdownMenuItem onClick={reopen}>
                            <RotateCcwIcon />
                            {t('finance.otherPayments.actions.reopen')}
                        </DropdownMenuItem>
                    )}
                    {canEdit && (
                        <DropdownMenuItem render={<Link href={route('other-payments.edit', payment.id)} />}>
                            <PencilIcon />
                            {t('finance.otherPayments.actions.edit')}
                        </DropdownMenuItem>
                    )}
                    {payment.receiptUrl && (
                        <DropdownMenuItem render={<a href={payment.receiptUrl} target="_blank" rel="noreferrer" />}>
                            <ExternalLinkIcon />
                            {t('finance.otherPayments.actions.receipt')}
                        </DropdownMenuItem>
                    )}
                </DropdownMenuGroup>
                {canEdit && payment.status !== 'cancelled' && (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onClick={() => onOpen('cancel')}>
                            <BanIcon />
                            {t('finance.otherPayments.actions.cancel')}
                        </DropdownMenuItem>
                    </>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/**
 * The property's expenses, such as electricity and water or cleaning,
 * laid out like the income sheet: the day, the number, what it was with
 * its type, who was paid, how, where it stands and the amount, with the
 * total paid underneath. One still to pay is paid with its button; the
 * menu puts a payment back to pay, cancels it, or opens it to correct. A
 * cancelled one is struck through and left out of the total; cash says
 * whether the camp boss has settled it with an admin yet.
 */
export default function OtherPaymentsPanel({ payments, currency, methods, readOnly = false }) {
    const { t, formatDate } = useTranslation();
    const can = useCan();
    const [dialog, setDialog] = useState(null);
    const close = (open) => !open && setDialog(null);
    const paid = payments.filter((payment) => payment.status === 'paid');
    const total = Math.round(paid.reduce((sum, payment) => sum + payment.amount, 0) * 100) / 100;
    const muted = (payment) => payment.status === 'cancelled' && 'text-muted-foreground';

    const columns = [
        {
            id: 'date',
            header: t('propertyPayments.sheet.date'),
            cell: (payment) => <span className={cn('font-medium tabular-nums', muted(payment))}>{formatDate(payment.date)}</span>,
        },
        {
            id: 'number',
            header: t('propertyPayments.sheet.number'),
            cell: (payment) => <span className="font-mono text-[0.8125rem] text-brand-ink">{payment.number}</span>,
        },
        {
            id: 'expense',
            header: t('propertyPayments.sheet.expense'),
            cell: (payment) => {
                const TypeIcon = EXPENSE_TYPE_ICONS[payment.type] ?? ReceiptIcon;

                return (
                    <span className={cn('flex max-w-64 items-center gap-1.5', muted(payment))} title={payment.reference ?? undefined}>
                        <TypeIcon aria-hidden="true" className="size-3.5 shrink-0 text-gold-ink" />
                        <span dir="auto" className="truncate font-medium">
                            {payment.title}
                        </span>
                    </span>
                );
            },
        },
        {
            id: 'type',
            header: t('propertyPayments.sheet.type'),
            cell: (payment) => <span className="text-foreground/80">{t(`finance.otherPayments.types.${payment.type}`)}</span>,
        },
        {
            id: 'to',
            header: t('propertyPayments.sheet.paidTo'),
            cell: (payment) =>
                payment.paidTo ? (
                    <span dir="auto" title={payment.paidTo} className="block max-w-48 truncate">
                        {payment.paidTo}
                    </span>
                ) : (
                    <span className="text-muted-foreground">—</span>
                ),
        },
        {
            id: 'method',
            header: t('propertyPayments.sheet.method'),
            cell: (payment) => {
                if (!payment.method) {
                    return <span className="text-muted-foreground">—</span>;
                }

                const Icon = METHOD_ICONS[payment.method];

                return (
                    <span className="inline-flex items-center gap-1.5">
                        {Icon && <Icon aria-hidden="true" className="size-3.5 text-muted-foreground" />}
                        {t(`leasing.methods.${payment.method}`)}
                    </span>
                );
            },
        },
        {
            id: 'status',
            header: t('propertyPayments.sheet.status'),
            cell: (payment) => (
                <span
                    className="flex items-center gap-1.5"
                    title={
                        payment.handedOverOn
                            ? t('propertyPayments.receipts.confirmedBy', { name: payment.handedOverTo ?? '—', date: formatDate(payment.handedOverOn) })
                            : undefined
                    }
                >
                    <OtherPaymentStatusBadge status={payment.status} isOverdue={payment.isOverdue} />
                    {payment.status === 'paid' && payment.method === 'cash' && <HandoverBadge item={payment} spent />}
                </span>
            ),
        },
        {
            id: 'amount',
            header: t('propertyPayments.sheet.amount'),
            align: 'end',
            cell: (payment) => (
                <span
                    className={cn(
                        'font-semibold tabular-nums',
                        payment.status === 'pending' && 'text-gold-ink',
                        payment.status === 'cancelled' && 'font-normal text-muted-foreground line-through',
                    )}
                >
                    <Money value={payment.amount} currency={currency} />
                </span>
            ),
        },
    ];

    return (
        <div className="border-t">
            <DataTable
                columns={columns}
                rows={payments}
                variant="sheet"
                actions={(payment) => (
                    <span className="flex items-center justify-end gap-1">
                        {payment.status === 'pending' && !readOnly && can('other_payments.edit') && (
                            <Button type="button" variant="outline" size="xs" onClick={() => setDialog({ type: 'pay', payment })} className="text-success">
                                <CircleCheckIcon data-icon="inline-start" />
                                {t('finance.otherPayments.actions.paid')}
                            </Button>
                        )}
                        <PaymentActions payment={payment} onOpen={(type) => setDialog({ type, payment })} readOnly={readOnly} />
                    </span>
                )}
                totals={{
                    date: (
                        <span className="flex items-baseline gap-1.5">
                            {t('propertyPayments.sheet.totalPaid')}
                            <span className="text-xs font-normal text-muted-foreground">{t('propertyPayments.figures.payments', { count: paid.length })}</span>
                        </span>
                    ),
                    amount: <span className="tabular-nums"><Money value={total} currency={currency} /></span>,
                }}
            />

            {dialog?.type === 'pay' && <PayDialog key={dialog.payment.id} payment={dialog.payment} currency={currency} methods={methods} open onOpenChange={close} />}
            {dialog?.type === 'cancel' && <CancelDialog key={dialog.payment.id} payment={dialog.payment} open onOpenChange={close} />}
        </div>
    );
}
