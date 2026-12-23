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
import { router, useForm } from '@inertiajs/react';
import { BanknoteIcon, CircleAlertIcon, GiftIcon, PaperclipIcon, PlusIcon, Undo2Icon, UsersRoundIcon, XIcon } from 'lucide-react';
import { useState } from 'react';

// A payment method left to each person's usual one, when paying a whole month.
const EACH = 'each';

const amount = (value) => Number.parseFloat(value) || 0;

/**
 * Add overtime, or take off an advance or a fine, with the net pay worked
 * out as the figures change. Bonuses are given with a payment instead.
 */
export function AdjustDialog({ salary, currency, open, onOpenChange }) {
    const { t, formatMoney } = useTranslation();
    const form = useForm({ additions: salary.additions || '', deductions: salary.deductions || '', note: salary.note ?? '' });
    const { data, setData, errors, processing } = form;
    const net = Math.max(0, salary.earned - salary.absenceDeduction + amount(data.additions) + salary.bonuses - amount(data.deductions));
    const lines = [
        [t('staff.payroll.adjust.earned', { payable: salary.payableDays, total: salary.daysInMonth }), salary.earned, null],
        [t('staff.payroll.adjust.absences'), salary.absenceDeduction, '−'],
        [t('staff.payroll.adjust.additions'), amount(data.additions), '+'],
        ...(salary.bonuses > 0 ? [[t('staff.payroll.bonus.label'), salary.bonuses, '+']] : []),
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
 * A payment's bonus: how much and what for, with (for staff admins) a way
 * to take it back when it was given by mistake, asked once more first.
 */
function PayoutBonus({ payout, salaryId, currency, canRemove }) {
    const { t, formatMoney } = useTranslation();
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState(false);
    const isBonusOnly = payout.amount - payout.bonus <= 0;

    const remove = () =>
        router.delete(route('payroll.bonus.destroy', [salaryId, payout.id]), {
            preserveScroll: true,
            onStart: () => setBusy(true),
            onFinish: () => setBusy(false),
        });

    return (
        <div className="flex flex-col gap-1.5 rounded-lg bg-gold/10 px-2.5 py-1.5 text-xs ring-1 ring-gold/30">
            <div className="flex items-center gap-2">
                <GiftIcon className="size-3.5 shrink-0 text-gold-ink" />
                <span className="min-w-0 flex-1 truncate">
                    <span className="font-semibold tabular-nums">{t('staff.payroll.bonus.included', { amount: formatMoney(payout.bonus, currency) })}</span>
                    {payout.bonusReason && (
                        <span dir="auto" className="text-muted-foreground">
                            {' · '}
                            {payout.bonusReason}
                        </span>
                    )}
                </span>
                {canRemove && !confirming && (
                    <Button type="button" variant="ghost" size="xs" className="-me-1 text-muted-foreground hover:text-destructive" onClick={() => setConfirming(true)}>
                        <Undo2Icon data-icon="inline-start" />
                        {t('staff.payroll.bonus.remove')}
                    </Button>
                )}
            </div>
            {confirming && (
                <div className="flex flex-wrap items-center gap-2 border-t border-gold/30 pt-1.5">
                    <span className="min-w-0 flex-1 text-pretty text-muted-foreground">
                        {isBonusOnly ? t('staff.payroll.bonus.removeOnly') : t('staff.payroll.bonus.removeKeeps', { amount: formatMoney(payout.amount - payout.bonus, currency) })}
                    </span>
                    <Button type="button" variant="ghost" size="xs" onClick={() => setConfirming(false)} disabled={busy}>
                        <XIcon data-icon="inline-start" />
                        {t('staff.payroll.bonus.keep')}
                    </Button>
                    <Button type="button" variant="destructive" size="xs" onClick={remove} disabled={busy}>
                        {t('staff.payroll.bonus.confirmRemove')}
                    </Button>
                </div>
            )}
        </div>
    );
}

/**
 * One salary's payments, oldest first: the amount, the day, how it was paid
 * and its reference, who recorded it, any bonus given with it, and a link
 * to the proof when there is one. With `salaryId` and `canManage`, a bonus
 * can be taken back.
 */
export function PaymentList({ payouts, currency, salaryId = null, canManage = false }) {
    const { t, formatMoney, formatDate } = useTranslation();

    return (
        <ul className="flex flex-col divide-y rounded-xl ring-1 ring-foreground/10">
            {payouts.map((payout) => {
                const Icon = METHOD_ICONS[payout.paymentMethod] ?? BanknoteIcon;

                return (
                    <li key={payout.id} className="flex flex-col gap-2 px-3.5 py-2.5">
                        <div className="flex items-center gap-3">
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
                        </div>
                        {payout.bonus > 0 && <PayoutBonus payout={payout} salaryId={salaryId} currency={currency} canRemove={canManage && salaryId !== null} />}
                    </li>
                );
            })}
        </ul>
    );
}

/**
 * The payments made towards a salary, to look at (and open their proofs),
 * with the bonuses given with them, which staff admins can take back.
 */
export function PaymentsDialog({ salary, currency, canManage, open, onOpenChange }) {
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
                <PaymentList payouts={salary.payouts ?? []} currency={currency} salaryId={salary.id} canManage={canManage} />
                <DialogFooter>
                    <DialogClose render={<Button type="button" variant="outline" />}>{t('staff.payroll.payments.close')}</DialogClose>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

// Reasons for a bonus to pick with one tap, or type another.
const BONUS_REASONS = ['goodWork', 'eid', 'yearEnd'];

/**
 * A bonus given with a payment: how much, and what it is for (one of a few
 * common reasons, or typed). `onClose` takes it off the payment again.
 */
function BonusFields({ data, setData, errors, currency, onClose }) {
    const { t } = useTranslation();

    return (
        <div className="flex flex-col gap-3 rounded-xl bg-gold/10 p-3.5 ring-1 ring-gold/30 sm:col-span-2">
            <div className="flex items-center gap-2">
                <GiftIcon className="size-4 text-gold-ink" />
                <span className="flex-1 text-sm font-medium">{t('staff.payroll.bonus.title')}</span>
                {onClose && (
                    <Button type="button" variant="ghost" size="icon-xs" aria-label={t('staff.payroll.bonus.cancel')} onClick={onClose}>
                        <XIcon />
                    </Button>
                )}
            </div>
            <MoneyField
                id="pay-bonus"
                label={t('staff.payroll.bonus.amount')}
                value={data.bonus}
                onChange={(value) => setData('bonus', value)}
                currency={currency}
                placeholder="0"
                error={errors.bonus}
            />
            <div className="flex flex-col gap-2">
                <TextField
                    id="pay-bonus-reason"
                    label={t('staff.payroll.bonus.reason')}
                    placeholder={t('staff.payroll.bonus.reasonPlaceholder')}
                    value={data.bonus_reason}
                    onChange={(value) => setData('bonus_reason', value)}
                    error={errors.bonus_reason}
                    maxLength={150}
                />
                <div className="flex flex-wrap gap-2">
                    {BONUS_REASONS.map((key) => (
                        <Button key={key} type="button" variant="outline" size="sm" onClick={() => setData('bonus_reason', t(`staff.payroll.bonus.reasons.${key}`))}>
                            {t(`staff.payroll.bonus.reasons.${key}`)}
                        </Button>
                    ))}
                </div>
            </div>
        </div>
    );
}

/**
 * Record money paid towards one salary (`salary`), or what is left of every
 * salary in `month` (`salary` null): how much, the day, how it was paid, a
 * reference and, if there is one, a proof (a screenshot, receipt or
 * invoice). Paying all that is left makes a salary paid; less makes it
 * partly paid. `mode` `full` fills in all that is left; `part` leaves the
 * amount to type; `bonus` gives a bonus alone, such as after the salary
 * was paid in full. Paying one salary can carry a bonus with its reason,
 * paid on top of the amount.
 */
export function PayDialog({ salary, mode = 'full', month, monthName, remaining, currency, paymentMethods, open, onOpenChange }) {
    const { t, formatMoney } = useTranslation();
    const isAll = salary === null;
    const isBonusOnly = !isAll && mode === 'bonus';
    const left = isAll ? remaining.amount : salary.remaining;
    const usualMethod = isAll ? EACH : paymentMethods.includes(salary.staff.paymentMethod) ? salary.staff.paymentMethod : paymentMethods[0];
    const form = useForm({
        amount: isBonusOnly ? '0' : isAll || mode === 'full' ? String(left) : '',
        bonus: '',
        bonus_reason: '',
        paid_on: todayIso(),
        payment_method: usualMethod,
        reference: '',
        proof: null,
    });
    const { data, setData, errors, processing } = form;
    const [withBonus, setWithBonus] = useState(isBonusOnly);
    const paying = amount(data.amount);
    const bonus = withBonus ? amount(data.bonus) : 0;
    const stillLeft = Math.max(0, Math.round((left - paying) * 100) / 100);
    const methods = paymentMethods.map((method) => ({ value: method, label: t(`staff.paymentMethods.${method}`), icon: METHOD_ICONS[method] }));
    const half = Math.round((left / 2) * 100) / 100;

    const closeBonus = () => {
        setWithBonus(false);
        setData((values) => ({ ...values, bonus: '', bonus_reason: '' }));
    };

    const submit = () => {
        form.transform(({ amount: typed, bonus: bonusTyped, bonus_reason: reason, ...values }) => ({
            ...values,
            payment_method: values.payment_method === EACH ? null : values.payment_method,
            ...(isAll ? { month } : { amount: typed, ...(withBonus ? { bonus: bonusTyped, bonus_reason: reason } : {}) }),
        }));
        form.post(isAll ? route('payroll.pay-all') : route('payroll.pay', salary.id), { forceFormData: true, preserveScroll: true, onSuccess: () => onOpenChange(false) });
    };

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={
                isAll
                    ? t('staff.payroll.pay.titleAll', { month: monthName })
                    : isBonusOnly
                      ? t('staff.payroll.bonus.dialogTitle', { name: salary.staff.name })
                      : t('staff.payroll.pay.title', { name: salary.staff.name })
            }
            description={
                isAll
                    ? t('staff.payroll.pay.descriptionAll', { count: remaining.count, amount: formatMoney(remaining.amount, currency) })
                    : isBonusOnly
                      ? t('staff.payroll.bonus.dialogDescription')
                      : salary.amountPaid > 0
                      ? t('staff.payroll.pay.descriptionLeft', { net: formatMoney(salary.netPay, currency), paid: formatMoney(salary.amountPaid, currency), left: formatMoney(left, currency) })
                      : t('staff.payroll.pay.description', { amount: formatMoney(salary.netPay, currency) })
            }
            submitLabel={isBonusOnly ? t('staff.payroll.bonus.submit') : t('staff.payroll.pay.submit')}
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
                {!isAll && !isBonusOnly && (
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
                        {errors.amount && isBonusOnly && <p className="text-sm text-destructive">{errors.amount}</p>}
                    </div>
                )}
                {!isAll &&
                    (withBonus ? (
                        <BonusFields data={data} setData={setData} errors={errors} currency={currency} onClose={isBonusOnly ? null : closeBonus} />
                    ) : (
                        <Button type="button" variant="outline" className="justify-start border-dashed sm:col-span-2" onClick={() => setWithBonus(true)}>
                            <PlusIcon data-icon="inline-start" />
                            <GiftIcon data-icon="inline-start" className="text-gold-ink" />
                            {t('staff.payroll.bonus.add')}
                        </Button>
                    ))}
                {!isAll && !isBonusOnly && bonus > 0 && (
                    <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-lg bg-muted/60 px-3 py-2 text-sm sm:col-span-2">
                        <span className="text-muted-foreground">{t('staff.payroll.bonus.totalSplit', { salary: formatMoney(paying, currency), bonus: formatMoney(bonus, currency) })}</span>
                        <span className="font-semibold tabular-nums">{t('staff.payroll.bonus.total', { amount: formatMoney(paying + bonus, currency) })}</span>
                    </p>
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
