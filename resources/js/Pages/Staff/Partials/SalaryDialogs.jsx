import ActionDialog from '@/Components/ActionDialog';
import { METHOD_ICONS } from '@/Components/FinanceBadges';
import { ChoiceField, MoneyField, TextareaField, TextField } from '@/Components/FormFields';
import { SalaryStatusBadge } from '@/Components/StaffBadges';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FieldGroup } from '@/components/ui/field';
import { todayIso } from '@/hooks/use-leasing-format';
import { useTranslation } from '@/hooks/use-translation';
import { shrinkImage } from '@/lib/images';
import { cn } from '@/lib/utils';
import { InvoiceInput } from '@/Pages/Maintenance/Partials/CostFields';
import { useForm } from '@inertiajs/react';
import { BanknoteIcon, CircleAlertIcon, PaperclipIcon, UsersRoundIcon } from 'lucide-react';

// A payment method left to each person's usual one, when paying a whole month.
const EACH = 'each';

const amount = (value) => Number.parseFloat(value) || 0;

/**
 * Add a bonus or overtime, or take off an advance or a fine, with the net
 * pay worked out as the figures change.
 */
export function AdjustDialog({ salary, currency, open, onOpenChange }) {
    const { t, formatMoney } = useTranslation();
    const form = useForm({ additions: salary.additions || '', deductions: salary.deductions || '', note: salary.note ?? '' });
    const { data, setData, errors, processing } = form;
    const net = Math.max(0, salary.earned - salary.absenceDeduction + amount(data.additions) - amount(data.deductions));
    const lines = [
        [t('staff.payroll.adjust.earned', { payable: salary.payableDays, total: salary.daysInMonth }), salary.earned, null],
        [t('staff.payroll.adjust.absences'), salary.absenceDeduction, '−'],
        [t('staff.payroll.adjust.additions'), amount(data.additions), '+'],
        [t('staff.payroll.adjust.deductions'), amount(data.deductions), '−'],
    ];

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('staff.payroll.adjust.title', { name: salary.staff.name })}
            description={t('staff.payroll.adjust.description')}
            submitLabel={t('staff.payroll.adjust.save')}
            processing={processing}
            onSubmit={() => form.put(route('payroll.update', salary.id), { preserveScroll: true, onSuccess: () => onOpenChange(false) })}
        >
            {errors.salary && (
                <Alert variant="destructive">
                    <CircleAlertIcon />
                    <AlertDescription>{errors.salary}</AlertDescription>
                </Alert>
            )}
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <MoneyField
                    id="adjust-additions"
                    label={t('staff.payroll.adjust.additions')}
                    value={data.additions}
                    onChange={(value) => setData('additions', value)}
                    currency={currency}
                    placeholder="0"
                    description={t('staff.payroll.adjust.additionsHint')}
                    error={errors.additions}
                />
                <MoneyField
                    id="adjust-deductions"
                    label={t('staff.payroll.adjust.deductions')}
                    value={data.deductions}
                    onChange={(value) => setData('deductions', value)}
                    currency={currency}
                    placeholder="0"
                    description={t('staff.payroll.adjust.deductionsHint')}
                    error={errors.deductions}
                />
                <TextareaField
                    id="adjust-note"
                    label={t('staff.payroll.adjust.note')}
                    value={data.note}
                    onChange={(value) => setData('note', value)}
                    error={errors.note}
                    rows={2}
                    optional
                    className="sm:col-span-2"
                />
            </FieldGroup>
            <dl className="flex flex-col gap-1.5 rounded-xl bg-brand-cyan/[0.06] p-4 text-sm ring-1 ring-brand-cyan/15">
                {lines.map(([label, value, sign]) => (
                    <div key={label} className="flex items-center justify-between gap-3">
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd className="tabular-nums">
                            {sign && value > 0 && <span className="text-muted-foreground">{sign} </span>}
                            {formatMoney(value, currency)}
                        </dd>
                    </div>
                ))}
                <div className="mt-1 flex items-center justify-between gap-3 border-t border-brand-cyan/15 pt-2.5">
                    <dt className="font-medium">{t('staff.payroll.adjust.net')}</dt>
                    <dd className="font-heading text-lg font-bold tabular-nums">{formatMoney(net, currency)}</dd>
                </div>
            </dl>
        </ActionDialog>
    );
}

/**
 * One salary's payments, oldest first: the amount, the day, how it was paid
 * and its reference, who recorded it, and a link to the proof when there is one.
 */
export function PaymentList({ payouts, currency }) {
    const { t, formatMoney, formatDate } = useTranslation();

    return (
        <ul className="flex flex-col divide-y rounded-xl ring-1 ring-foreground/10">
            {payouts.map((payout) => {
                const Icon = METHOD_ICONS[payout.paymentMethod] ?? BanknoteIcon;

                return (
                    <li key={payout.id} className="flex items-center gap-3 px-3.5 py-2.5">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-success/10 text-success">
                            <Icon className="size-4" />
                        </span>
                        <div className="flex min-w-0 flex-1 flex-col">
                            <span className="font-semibold tabular-nums">{formatMoney(payout.amount, currency)}</span>
                            <span className="truncate text-xs text-muted-foreground tabular-nums">
                                {[
                                    formatDate(payout.paidOn),
                                    payout.paymentMethod && t(`staff.paymentMethods.${payout.paymentMethod}`),
                                    payout.reference,
                                    payout.paidBy && t('staff.payroll.payments.by', { name: payout.paidBy }),
                                ]
                                    .filter(Boolean)
                                    .join(' · ')}
                            </span>
                        </div>
                        {payout.proofUrl && (
                            <Button variant="outline" size="sm" nativeButton={false} render={<a href={payout.proofUrl} target="_blank" rel="noreferrer" title={payout.proofName ?? undefined} />}>
                                <PaperclipIcon data-icon="inline-start" />
                                {t('staff.payroll.payments.proof')}
                            </Button>
                        )}
                    </li>
                );
            })}
        </ul>
    );
}

/**
 * The payments made towards a salary, to look at (and open their proofs).
 */
export function PaymentsDialog({ salary, currency, open, onOpenChange }) {
    const { t, formatMoney } = useTranslation();

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>{t('staff.payroll.payments.title', { name: salary.staff.name })}</DialogTitle>
                    <DialogDescription>
                        {t('staff.payroll.payments.description', { paid: formatMoney(salary.amountPaid, currency), net: formatMoney(salary.netPay, currency) })}
                    </DialogDescription>
                </DialogHeader>
                <PaymentList payouts={salary.payouts ?? []} currency={currency} />
                <DialogFooter>
                    <DialogClose render={<Button type="button" variant="outline" />}>{t('staff.payroll.payments.close')}</DialogClose>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

/**
 * Record money paid towards one salary (`salary`), or what is left of every
 * salary in `month` (`salary` null): how much, the day, how it was paid, a
 * reference and, if there is one, a proof (a screenshot, receipt or
 * invoice). Paying all that is left makes a salary paid; less makes it
 * partly paid. `mode` `full` fills in all that is left; `part` leaves the
 * amount to type.
 */
export function PayDialog({ salary, mode = 'full', month, monthName, remaining, currency, paymentMethods, open, onOpenChange }) {
    const { t, formatMoney } = useTranslation();
    const isAll = salary === null;
    const left = isAll ? remaining.amount : salary.remaining;
    const usualMethod = isAll ? EACH : paymentMethods.includes(salary.staff.paymentMethod) ? salary.staff.paymentMethod : paymentMethods[0];
    const form = useForm({ amount: isAll || mode === 'full' ? String(left) : '', paid_on: todayIso(), payment_method: usualMethod, reference: '', proof: null });
    const { data, setData, errors, processing } = form;
    const paying = amount(data.amount);
    const stillLeft = Math.max(0, Math.round((left - paying) * 100) / 100);
    const methods = paymentMethods.map((method) => ({ value: method, label: t(`staff.paymentMethods.${method}`), icon: METHOD_ICONS[method] }));
    const half = Math.round((left / 2) * 100) / 100;

    const submit = () => {
        form.transform(({ amount: typed, ...values }) => ({
            ...values,
            payment_method: values.payment_method === EACH ? null : values.payment_method,
            ...(isAll ? { month } : { amount: typed }),
        }));
        form.post(isAll ? route('payroll.pay-all') : route('payroll.pay', salary.id), { forceFormData: true, preserveScroll: true, onSuccess: () => onOpenChange(false) });
    };

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={isAll ? t('staff.payroll.pay.titleAll', { month: monthName }) : t('staff.payroll.pay.title', { name: salary.staff.name })}
            description={
                isAll
                    ? t('staff.payroll.pay.descriptionAll', { count: remaining.count, amount: formatMoney(remaining.amount, currency) })
                    : salary.amountPaid > 0
                      ? t('staff.payroll.pay.descriptionLeft', { net: formatMoney(salary.netPay, currency), paid: formatMoney(salary.amountPaid, currency), left: formatMoney(left, currency) })
                      : t('staff.payroll.pay.description', { amount: formatMoney(salary.netPay, currency) })
            }
            submitLabel={t('staff.payroll.pay.submit')}
            processing={processing}
            className="max-h-[92dvh] overflow-y-auto sm:max-w-lg"
            onSubmit={submit}
        >
            {errors.salary && (
                <Alert variant="destructive">
                    <CircleAlertIcon />
                    <AlertDescription>{errors.salary}</AlertDescription>
                </Alert>
            )}
            {!isAll && salary.payouts?.length > 0 && <PaymentList payouts={salary.payouts} currency={currency} />}
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
                {!isAll && (
                    <div className="flex flex-col gap-2 sm:col-span-2">
                        <MoneyField id="pay-amount" label={t('staff.payroll.pay.amount')} value={data.amount} onChange={(value) => setData('amount', value)} currency={currency} error={errors.amount} />
                        <div className="flex flex-wrap gap-2">
                            <Button type="button" variant="outline" size="sm" onClick={() => setData('amount', String(left))}>
                                {t('staff.payroll.pay.allLeft', { amount: formatMoney(left, currency) })}
                            </Button>
                            {half > 0 && (
                                <Button type="button" variant="outline" size="sm" onClick={() => setData('amount', String(half))}>
                                    {t('staff.payroll.pay.half', { amount: formatMoney(half, currency) })}
                                </Button>
                            )}
                        </div>
                        {paying > 0 && paying <= left && (
                            <p
                                className={cn(
                                    'flex items-center gap-2 rounded-lg px-3 py-2 text-sm ring-1',
                                    stillLeft === 0 ? 'bg-success/[0.08] text-success ring-success/20' : 'bg-brand-cyan/[0.06] text-brand-ink ring-brand-cyan/20',
                                )}
                            >
                                <SalaryStatusBadge status={stillLeft === 0 ? 'paid' : 'partial'} />
                                {stillLeft === 0 ? t('staff.payroll.pay.willBePaid') : t('staff.payroll.pay.willBePartial', { amount: formatMoney(stillLeft, currency) })}
                            </p>
                        )}
                    </div>
                )}
                <TextField id="pay-date" type="date" label={t('staff.payroll.pay.paidOn')} value={data.paid_on} onChange={(value) => setData('paid_on', value)} max={todayIso()} error={errors.paid_on} />
                {data.payment_method !== 'cash' && (
                    <TextField
                        id="pay-reference"
                        label={t(data.payment_method === 'cheque' ? 'staff.payroll.pay.chequeNumber' : 'staff.payroll.pay.reference')}
                        placeholder={data.payment_method === 'cheque' ? undefined : t('staff.payroll.pay.referencePlaceholder')}
                        value={data.reference}
                        onChange={(value) => setData('reference', value)}
                        error={errors.reference}
                        optional
                        inputClassName="font-mono"
                    />
                )}
                <ChoiceField
                    id="pay-method"
                    label={t('staff.payroll.pay.method')}
                    value={data.payment_method}
                    onChange={(value) => setData('payment_method', value)}
                    options={isAll ? [{ value: EACH, label: t('staff.payroll.pay.methodEach'), icon: UsersRoundIcon }, ...methods] : methods}
                    error={errors.payment_method}
                    className="sm:col-span-2"
                />
                <InvoiceInput
                    id="pay-proof"
                    label={t('staff.payroll.pay.proof')}
                    addText={t('staff.payroll.pay.proofAdd')}
                    file={data.proof}
                    url={null}
                    removed={false}
                    onFile={(file) => shrinkImage(file).then((smaller) => setData('proof', smaller))}
                    onRemove={() => setData('proof', null)}
                    error={errors.proof}
                    className="sm:col-span-2"
                />
            </FieldGroup>
        </ActionDialog>
    );
}
