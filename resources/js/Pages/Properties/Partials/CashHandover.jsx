import ActionDialog from '@/Components/ActionDialog';
import DataTable from '@/Components/DataTable';
import { ToneBadge } from '@/Components/LeasingBadges';
import Money, { MoneyText } from '@/Components/Money';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from '@/components/ui/input-group';
import { Textarea } from '@/components/ui/textarea';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { useForm } from '@inertiajs/react';
import { CircleCheckIcon, HandCoinsIcon } from 'lucide-react';
import { useState } from 'react';

/**
 * Where a cash payment stands: cash collected is with the camp boss, or
 * with the area manager who took it, until an admin receives it; a bill
 * paid in cash out of it is to settle until an admin counts it off the
 * handover.
 */
export function HandoverBadge({ item, spent = false }) {
    const { t } = useTranslation();
    const wording = spent ? 'spent' : 'receipts';

    if (item.withAreaManager) {
        return (
            <ToneBadge tone="info" icon={HandCoinsIcon}>
                {t('propertyPayments.receipts.withAreaManager')}
            </ToneBadge>
        );
    }

    return item.awaitsHandover ? (
        <ToneBadge tone="warning" icon={HandCoinsIcon}>
            {t(`propertyPayments.${wording}.${spent ? 'toSettle' : 'withCampBoss'}`)}
        </ToneBadge>
    ) : (
        <ToneBadge tone="success" icon={CircleCheckIcon}>
            {t(`propertyPayments.${wording}.${spent ? 'settled' : 'handedOver'}`)}
        </ToneBadge>
    );
}

const sumOf = (items) => items.reduce((sum, item) => sum + item.amount, 0);
const cents = (amount) => Math.round(amount * 100) / 100;

/**
 * For an admin: settle the cash the camp boss handles here, everything on
 * screen at once, after a check of the sums: the cash collected (rent and
 * property income), less the bills paid out of it, plus what the camp boss
 * kept from the last handover (`kept`), is what is due (or, below nothing,
 * what the company owes them). The admin enters what they actually take,
 * all of it by default; whatever they leave stays with the camp boss for
 * the next expenses and is due next time. Hidden when there is nothing to
 * settle.
 */
export function CashHandoverButton({ receipts, incomes = [], bills, others, kept = 0, currency, propertyId, size }) {
    const { t, formatCurrency } = useTranslation();
    const words = (key, values) => t(`propertyPayments.handover.${key}`, values);
    const [isOpen, setIsOpen] = useState(false);
    const form = useForm({ received: '', note: '' });
    const waiting = {
        receipts: receipts.filter((receipt) => receipt.awaitsHandover),
        incomes: incomes.filter((income) => income.awaitsHandover),
        bills: bills.filter((bill) => bill.awaitsHandover),
        others: others.filter((payment) => payment.awaitsHandover),
    };
    const collected = sumOf(waiting.receipts) + sumOf(waiting.incomes);
    const spent = sumOf(waiting.bills) + sumOf(waiting.others);
    const due = cents(collected - spent + kept);
    const isOwed = due < 0;
    const count = waiting.receipts.length + waiting.incomes.length + waiting.bills.length + waiting.others.length;

    if (count === 0 && kept === 0) {
        return null;
    }

    const open = () => {
        form.clearErrors();
        form.setData({ received: String(Math.abs(due)), note: '' });
        setIsOpen(true);
    };
    const entered = form.data.received === '' ? NaN : Number(form.data.received);
    const amount = Number.isFinite(entered) ? cents(entered) : 0;
    // What stays with the camp boss: left in their hands, or, when the company owes them, still owed.
    const left = cents(Math.max(Math.abs(due) - amount, 0));
    const isTooMuch = amount > Math.abs(due);

    const confirm = () => {
        form.transform((data) => ({
            receipts: waiting.receipts.map((receipt) => receipt.id),
            incomes: waiting.incomes.map((income) => income.id),
            bills: waiting.bills.map((bill) => bill.id),
            others: waiting.others.map((payment) => payment.id),
            kept_before: kept,
            received: data.received === '' ? 0 : data.received,
            note: data.note || null,
        }));
        form.post(route('properties.cash-handover.store', propertyId), {
            preserveScroll: true,
            onSuccess: () => setIsOpen(false),
        });
    };

    const lines = [
        { key: 'collected', amount: collected, detail: words('count', { count: waiting.receipts.length + waiting.incomes.length }) },
        { key: 'spent', amount: -spent, detail: t('propertyPayments.figures.bills', { count: waiting.bills.length + waiting.others.length }) },
        kept !== 0 && { key: kept > 0 ? 'keptBefore' : 'owedBefore', amount: kept, detail: words('keptBeforeDetail') },
    ].filter(Boolean);

    return (
        <>
            <Button variant="brand" size={size} onClick={open}>
                <CircleCheckIcon data-icon="inline-start" />
                {words('button')}
            </Button>
            <ActionDialog
                open={isOpen}
                onOpenChange={setIsOpen}
                title={words('title')}
                description={words('description')}
                submitLabel={words(isOwed ? 'submitPaid' : 'submit', { amount: formatCurrency(amount, currency) })}
                onSubmit={confirm}
                processing={form.processing}
            >
                <dl className="flex flex-col rounded-xl bg-emerald-500/[0.07] px-4 py-1.5 ring-1 ring-emerald-500/20 ring-inset">
                    {lines.map((line) => (
                        <div key={line.key} className="flex items-baseline justify-between gap-4 border-b border-emerald-500/15 py-2.5">
                            <dt className="flex flex-col">
                                <span className="text-sm font-medium">{words(line.key)}</span>
                                <span className="text-xs text-muted-foreground">{line.detail}</span>
                            </dt>
                            <dd className="font-heading text-[0.9375rem] font-bold tabular-nums">
                                {line.amount < 0 ? '−' : ''}
                                <Money value={Math.abs(line.amount)} currency={currency} />
                            </dd>
                        </div>
                    ))}
                    <div className="flex items-baseline justify-between gap-4 py-3">
                        <dt className="text-sm font-semibold">{words(isOwed ? 'owed' : 'total')}</dt>
                        <dd className={cn('font-heading text-2xl font-bold tracking-tight tabular-nums', isOwed && 'text-destructive')}>
                            <Money value={Math.abs(due)} currency={currency} />
                        </dd>
                    </div>
                </dl>

                {due !== 0 && (
                    <Field data-invalid={form.errors.received || isTooMuch ? true : undefined}>
                        <FieldLabel htmlFor={`handover-${propertyId}-received`}>{words(isOwed ? 'paidLabel' : 'receivedLabel')}</FieldLabel>
                        <InputGroup className="h-11">
                            <InputGroupAddon>
                                <InputGroupText>{currency}</InputGroupText>
                            </InputGroupAddon>
                            <InputGroupInput
                                id={`handover-${propertyId}-received`}
                                type="number"
                                inputMode="decimal"
                                min={0}
                                max={Math.abs(due)}
                                step="0.01"
                                value={form.data.received}
                                onChange={(event) => form.setData('received', event.target.value)}
                                aria-invalid={form.errors.received || isTooMuch ? true : undefined}
                                className="text-base font-semibold tabular-nums"
                            />
                        </InputGroup>
                        <FieldDescription>{words(isOwed ? 'paidHint' : 'receivedHint')}</FieldDescription>
                        <FieldError>{isTooMuch ? words('tooMuch', { amount: formatCurrency(Math.abs(due), currency) }) : form.errors.received}</FieldError>
                    </Field>
                )}

                {due !== 0 && !isTooMuch && left > 0 && (
                    <div
                        className={cn(
                            'flex items-center justify-between gap-4 rounded-xl px-4 py-3 ring-1 ring-inset',
                            isOwed ? 'bg-red-500/[0.06] ring-red-500/20' : 'bg-amber-500/[0.08] ring-amber-500/25',
                        )}
                    >
                        <span className="flex items-center gap-2.5 text-sm font-semibold">
                            <HandCoinsIcon className={cn('size-4.5 shrink-0', isOwed ? 'text-destructive' : 'text-amber-600 dark:text-amber-300')} />
                            <span className="flex flex-col">
                                {words(isOwed ? 'stillOwed' : 'staysWithCampBoss')}
                                <span className="text-xs font-normal text-muted-foreground">{words(isOwed ? 'stillOwedHint' : 'staysHint')}</span>
                            </span>
                        </span>
                        <span className={cn('font-heading text-lg font-bold tabular-nums', isOwed ? 'text-destructive' : 'text-amber-700 dark:text-amber-300')}>
                            <Money value={left} currency={currency} />
                        </span>
                    </div>
                )}

                <Field data-invalid={form.errors.note ? true : undefined}>
                    <FieldLabel htmlFor={`handover-${propertyId}-note`}>
                        {words('note')}
                        <span className="font-normal text-muted-foreground">({t('propertyPayments.record.optional')})</span>
                    </FieldLabel>
                    <Textarea
                        id={`handover-${propertyId}-note`}
                        value={form.data.note}
                        onChange={(event) => form.setData('note', event.target.value)}
                        rows={2}
                        maxLength={500}
                        placeholder={words('notePlaceholder')}
                    />
                    <FieldError>{form.errors.note}</FieldError>
                </Field>
                {form.errors.receipts && <p className="text-sm text-destructive">{form.errors.receipts}</p>}
            </ActionDialog>
        </>
    );
}

/**
 * The camp boss's cash handovers confirmed in the period, latest first, as
 * a sheet: the day and the admin, what was due, what the admin took (or
 * paid the camp boss) and what was left with the camp boss after it.
 */
export function CashHandoversSheet({ handovers, currency }) {
    const { t, formatDate } = useTranslation();
    const words = (key, values) => t(`propertyPayments.handovers.${key}`, values);
    const signed = (amount, className) => (
        <span className={cn('tabular-nums', className)}>
            {amount < 0 ? '−' : ''}
            <Money value={Math.abs(amount)} currency={currency} />
        </span>
    );
    const total = cents(handovers.reduce((sum, handover) => sum + handover.received, 0));

    const columns = [
        {
            id: 'date',
            header: t('propertyPayments.sheet.date'),
            cell: (handover) => <span className="font-medium tabular-nums">{formatDate(handover.on)}</span>,
        },
        {
            id: 'by',
            header: words('by'),
            cell: (handover) => (
                <span dir="auto" className="block max-w-48 truncate" title={handover.note ?? undefined}>
                    {handover.receivedBy ?? '—'}
                </span>
            ),
        },
        {
            id: 'due',
            header: words('due'),
            align: 'end',
            cell: (handover) => (
                <span className="flex flex-col items-end">
                    {signed(handover.due, 'font-medium')}
                    {handover.keptBefore !== 0 && (
                        <span className="text-xs text-muted-foreground">
                            <MoneyText currency={currency} text={(money) => words('withKept', { amount: money(Math.abs(handover.keptBefore)) })} />
                        </span>
                    )}
                </span>
            ),
        },
        {
            id: 'received',
            header: words('received'),
            align: 'end',
            cell: (handover) =>
                handover.received < 0 ? (
                    <span className="flex flex-col items-end">
                        {signed(Math.abs(handover.received), 'font-semibold text-destructive')}
                        <span className="text-xs text-muted-foreground">{words('paidToCampBoss')}</span>
                    </span>
                ) : (
                    signed(handover.received, 'font-semibold text-success')
                ),
        },
        {
            id: 'kept',
            header: words('kept'),
            align: 'end',
            cell: (handover) =>
                handover.kept === 0 ? (
                    <span className="text-muted-foreground">—</span>
                ) : (
                    <span className="flex flex-col items-end">
                        {signed(Math.abs(handover.kept), cn('font-semibold', handover.kept > 0 ? 'text-gold-ink' : 'text-destructive'))}
                        {handover.kept < 0 && <span className="text-xs text-muted-foreground">{words('owedToCampBoss')}</span>}
                    </span>
                ),
        },
        {
            id: 'note',
            header: words('note'),
            cell: (handover) =>
                handover.note ? (
                    <span dir="auto" title={handover.note} className="block max-w-64 truncate text-foreground/80">
                        {handover.note}
                    </span>
                ) : (
                    <span className="text-muted-foreground">—</span>
                ),
        },
    ];

    return (
        <div className="border-t">
            <DataTable
                columns={columns}
                rows={handovers}
                variant="sheet"
                totals={{
                    date: words('total'),
                    received: signed(total),
                    kept: handovers[0] && handovers[0].kept !== 0 ? signed(Math.abs(handovers[0].kept)) : null,
                }}
            />
        </div>
    );
}
