import DataTable from '@/Components/DataTable';
import { METHOD_ICONS } from '@/Components/FinanceBadges';
import { ToneBadge } from '@/Components/LeasingBadges';
import Money from '@/Components/Money';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from '@/components/ui/input-group';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useCan } from '@/hooks/use-can';
import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { router } from '@inertiajs/react';
import { CheckIcon, CircleCheckIcon, ClockIcon, DropletsIcon, RotateCcwIcon, ZapIcon } from 'lucide-react';
import { useState } from 'react';
import { HandoverBadge } from './CashHandover';

/**
 * Each kind of meter by its icon and colour: electricity on amber, water
 * on the brand cyan.
 */
export const METER_KINDS = {
    electricity: { icon: ZapIcon, tile: 'bg-gold/20 text-gold-ink' },
    water: { icon: DropletsIcon, tile: 'bg-brand-cyan/12 text-brand-ink' },
};

/**
 * What is typed into meter rows not paid yet, and paying them: one row, or
 * several of the same month at once (a property's, or every row entered).
 * A row counts as entered once it has an amount. Errors come back to the
 * row they are about; a busy key (a row's, or one the caller names) shows
 * which button is working.
 */
export function useMeterBills({ methods, today }) {
    const [drafts, setDrafts] = useState({});
    const [errors, setErrors] = useState({});
    const [busy, setBusy] = useState(null);

    const draftOf = (row) => drafts[row.key] ?? { amount: '', reading: '', method: methods[0] };
    const patch = (row, change) => setDrafts((current) => ({ ...current, [row.key]: { ...draftOf(row), ...change } }));
    const isEntered = (row) => !row.bill && Number(draftOf(row).amount) > 0;
    const entered = (rows) => rows.filter(isEntered);
    const forget = (keys) => (current) => Object.fromEntries(Object.entries(current).filter(([key]) => !keys.includes(key)));

    const pay = (rows, busyKey = rows[0]?.key) => {
        const ready = entered(rows);

        if (ready.length === 0 || busy) {
            return;
        }

        const keys = ready.map((row) => row.key);

        router.post(
            route('utility-bills.pay'),
            {
                billing_month: ready[0].month,
                paid_on: today,
                bills: ready.map((row) => ({
                    utility_meter_id: row.meter.id,
                    amount: draftOf(row).amount,
                    method: draftOf(row).method,
                    meter_reading: draftOf(row).reading.trim() || null,
                })),
            },
            {
                preserveScroll: true,
                onStart: () => setBusy(busyKey),
                onFinish: () => setBusy(null),
                onError: (rejected) =>
                    setErrors((current) => {
                        const next = forget(keys)(current);

                        Object.entries(rejected).forEach(([field, message]) => {
                            const index = Number(field.match(/^bills\.(\d+)\./)?.[1]);
                            const key = Number.isInteger(index) && ready[index] ? ready[index].key : keys[0];

                            next[key] ??= message;
                        });

                        return next;
                    }),
                onSuccess: () => {
                    setDrafts(forget(keys));
                    setErrors(forget(keys));
                },
            },
        );
    };
    const undo = (row) =>
        router.post(route('utility-bills.undo', row.bill.id), {}, { preserveScroll: true, onStart: () => setBusy(row.key), onFinish: () => setBusy(null) });

    return { draftOf, patch, entered, pay, undo, errors, busy };
}

/**
 * The property's electricity and water meters on its payments page, a row
 * for each meter in each month of the period.
 */
export default function UtilityMetersPanel({ rows, currency, methods, today, readOnly = false }) {
    const bills = useMeterBills({ methods, today });

    return <MeterBillsSheet rows={rows} currency={currency} methods={methods} bills={bills} readOnly={readOnly} />;
}

/**
 * Meter rows laid out like a spreadsheet. A month not paid yet is a row to
 * fill in: the reading if written down, how it was paid and the amount,
 * then the tick marks it paid today. A paid one shows what was entered,
 * and can be undone until an admin settles it in a cash handover. The
 * total paid is underneath.
 */
export function MeterBillsSheet({ rows, currency, methods, bills, readOnly = false }) {
    const { t, locale } = useTranslation();
    const can = useCan();
    const canPay = !readOnly && can('utility_bills.pay');
    const { draftOf, patch, errors, busy } = bills;
    const pay = (row) => bills.pay([row]);
    const undo = bills.undo;
    const monthName = new Intl.DateTimeFormat(LOCALES[locale].intl, { month: 'short', year: 'numeric' });
    const isOneMonth = new Set(rows.map((row) => row.month)).size === 1;
    const paid = rows.filter((row) => row.bill);
    const total = Math.round(paid.reduce((sum, row) => sum + row.bill.amount, 0) * 100) / 100;
    const methodItems = methods.map((method) => ({ value: method, label: t(`leasing.methods.${method}`), icon: METHOD_ICONS[method] }));

    const isOpen = (row) => !row.bill && canPay;
    const none = <span className="text-muted-foreground">—</span>;

    const columns = [
        ...(isOneMonth
            ? []
            : [
                  {
                      id: 'month',
                      header: t('propertyPayments.sheet.month'),
                      cell: (row) => <span className="font-medium whitespace-nowrap tabular-nums">{monthName.format(new Date(`${row.month}-01T00:00:00`))}</span>,
                  },
              ]),
        {
            id: 'meter',
            header: t('propertyPayments.sheet.meter'),
            cell: (row) => {
                const kind = METER_KINDS[row.meter.kind];

                return (
                    <span className="flex items-center gap-2" title={row.meter.location ?? undefined}>
                        <span className={cn('flex size-6 shrink-0 items-center justify-center rounded-md', kind.tile)}>
                            <kind.icon aria-hidden="true" className="size-3.5" />
                        </span>
                        <span className="flex min-w-0 flex-col leading-tight">
                            <span className="text-[0.6875rem] font-medium text-muted-foreground">{t(`propertyMeters.kinds.${row.meter.kind}`)}</span>
                            <span dir="ltr" className="truncate font-mono text-[0.8125rem] font-semibold">
                                {row.meter.meter_number}
                            </span>
                        </span>
                    </span>
                );
            },
        },
        {
            id: 'account',
            header: t('propertyPayments.sheet.account'),
            cell: (row) =>
                row.meter.account_number ? (
                    <span dir="ltr" className="font-mono text-[0.8125rem] text-foreground/80">
                        {row.meter.account_number}
                    </span>
                ) : (
                    none
                ),
        },
        {
            id: 'provider',
            header: t('propertyPayments.sheet.provider'),
            cell: (row) => {
                const parts = [row.meter.provider, row.meter.location].filter(Boolean);

                return parts.length > 0 ? (
                    <span dir="auto" className="block max-w-44 truncate" title={parts.join(' · ')}>
                        {parts.join(' · ')}
                    </span>
                ) : (
                    none
                );
            },
        },
        {
            id: 'reading',
            header: t('propertyPayments.sheet.reading'),
            className: 'py-1.5',
            cell: (row) =>
                isOpen(row) ? (
                    <Input
                        value={draftOf(row).reading}
                        onChange={(event) => patch(row, { reading: event.target.value })}
                        onKeyDown={(event) => event.key === 'Enter' && pay(row)}
                        placeholder={t('propertyMeters.pay.readingPlaceholder')}
                        aria-label={t('propertyMeters.pay.reading', { number: row.meter.meter_number })}
                        maxLength={30}
                        inputMode="decimal"
                        className="h-8 w-28 tabular-nums"
                    />
                ) : row.bill?.reading ? (
                    <span className="tabular-nums">{row.bill.reading}</span>
                ) : (
                    none
                ),
        },
        {
            id: 'method',
            header: t('propertyPayments.sheet.method'),
            className: 'py-1.5',
            cell: (row) => {
                if (isOpen(row)) {
                    return (
                        <Select items={methodItems} value={draftOf(row).method} onValueChange={(value) => patch(row, { method: value })}>
                            <SelectTrigger size="sm" aria-label={t('propertyMeters.pay.method', { number: row.meter.meter_number })} className="w-36">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectGroup>
                                    {methodItems.map((item) => (
                                        <SelectItem key={item.value} value={item.value}>
                                            {item.icon && <item.icon />}
                                            {item.label}
                                        </SelectItem>
                                    ))}
                                </SelectGroup>
                            </SelectContent>
                        </Select>
                    );
                }

                if (!row.bill?.method) {
                    return none;
                }

                const Icon = METHOD_ICONS[row.bill.method];

                return (
                    <span className="inline-flex items-center gap-1.5">
                        {Icon && <Icon aria-hidden="true" className="size-3.5 text-muted-foreground" />}
                        {t(`leasing.methods.${row.bill.method}`)}
                    </span>
                );
            },
        },
        {
            id: 'status',
            header: t('propertyPayments.sheet.status'),
            cell: (row) =>
                row.bill ? (
                    <span className="flex items-center gap-1.5" title={row.bill.number}>
                        <ToneBadge tone="success" icon={CircleCheckIcon}>
                            {t('propertyMeters.status.paid')}
                        </ToneBadge>
                        {row.bill.method === 'cash' && <HandoverBadge item={row.bill} spent />}
                    </span>
                ) : (
                    <ToneBadge tone="warning" icon={ClockIcon}>
                        {t('propertyMeters.status.toPay')}
                    </ToneBadge>
                ),
        },
        {
            id: 'amount',
            header: t('propertyPayments.sheet.amount'),
            align: 'end',
            className: 'py-1.5',
            cell: (row) => {
                if (row.bill) {
                    return <span className="font-semibold tabular-nums"><Money value={row.bill.amount} currency={currency} /></span>;
                }

                if (!canPay) {
                    return none;
                }

                return (
                    <span className="flex flex-col items-end gap-1">
                        <InputGroup className="h-8 w-36">
                            <InputGroupAddon>
                                <InputGroupText>{currency}</InputGroupText>
                            </InputGroupAddon>
                            <InputGroupInput
                                type="number"
                                inputMode="decimal"
                                min="0.01"
                                step="0.01"
                                value={draftOf(row).amount}
                                onChange={(event) => patch(row, { amount: event.target.value })}
                                onKeyDown={(event) => event.key === 'Enter' && pay(row)}
                                placeholder="0.00"
                                aria-label={t('propertyMeters.pay.amount', { number: row.meter.meter_number })}
                                aria-invalid={Boolean(errors[row.key])}
                                className="text-end tabular-nums"
                            />
                        </InputGroup>
                        {errors[row.key] && <span className="max-w-56 text-end text-xs text-destructive">{errors[row.key]}</span>}
                    </span>
                );
            },
        },
    ];

    return (
        <div className="border-t">
            <DataTable
                columns={columns}
                rows={rows}
                rowKey="key"
                variant="sheet"
                actions={(row) => {
                    if (!canPay) {
                        return null;
                    }

                    const isBusy = busy === row.key;

                    if (!row.bill) {
                        return (
                            <Tooltip>
                                <TooltipTrigger
                                    render={
                                        <Button
                                            type="button"
                                            variant="brand"
                                            size="icon-sm"
                                            onClick={() => pay(row)}
                                            disabled={isBusy || !(Number(draftOf(row).amount) > 0)}
                                            aria-label={t('propertyMeters.pay.submit', { number: row.meter.meter_number })}
                                        />
                                    }
                                >
                                    {isBusy ? <Spinner /> : <CheckIcon />}
                                </TooltipTrigger>
                                <TooltipContent>{t('propertyMeters.pay.submitHint')}</TooltipContent>
                            </Tooltip>
                        );
                    }

                    return (
                        row.bill.canUndo && (
                            <Tooltip>
                                <TooltipTrigger
                                    render={
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon-sm"
                                            onClick={() => undo(row)}
                                            disabled={isBusy}
                                            aria-label={t('propertyMeters.pay.undo', { number: row.bill.number })}
                                            className="text-muted-foreground hover:text-foreground"
                                        />
                                    }
                                >
                                    {isBusy ? <Spinner /> : <RotateCcwIcon />}
                                </TooltipTrigger>
                                <TooltipContent>{t('propertyMeters.pay.undoHint')}</TooltipContent>
                            </Tooltip>
                        )
                    );
                }}
                totals={{
                    meter: (
                        <span className="flex items-baseline gap-1.5">
                            {t('propertyPayments.sheet.totalPaid')}
                            <span className="text-xs font-normal text-muted-foreground">{t('propertyMeters.billsPaid', { count: paid.length, total: rows.length })}</span>
                        </span>
                    ),
                    amount: <span className="tabular-nums"><Money value={total} currency={currency} /></span>,
                }}
            />
        </div>
    );
}
