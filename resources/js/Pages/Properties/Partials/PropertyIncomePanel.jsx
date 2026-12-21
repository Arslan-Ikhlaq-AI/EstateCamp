import ActionDialog from '@/Components/ActionDialog';
import DataTable from '@/Components/DataTable';
import { INCOME_TYPE_ICONS, METHOD_ICONS, PropertyIncomeStatusBadge } from '@/Components/FinanceBadges';
import Money from '@/Components/Money';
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
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link, router, useForm } from '@inertiajs/react';
import { BanIcon, CoinsIcon, ExternalLinkIcon, MoreHorizontalIcon, PencilIcon, RotateCcwIcon } from 'lucide-react';
import { useState } from 'react';
import { HandoverBadge } from './CashHandover';

/**
 * Cancel an income added by mistake: it stops counting as income.
 */
function CancelDialog({ income, open, onOpenChange }) {
    const { t } = useTranslation();
    const form = useForm({ status: 'cancelled' });

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('finance.propertyIncome.cancel.title', { number: income.number })}
            description={t('finance.propertyIncome.cancel.description')}
            submitLabel={t('finance.propertyIncome.cancel.submit')}
            destructive
            processing={form.processing}
            onSubmit={() => form.post(route('property-incomes.status', income.id), { preserveScroll: true, onSuccess: () => onOpenChange(false) })}
        />
    );
}

function IncomeActions({ income, onCancel }) {
    const { t } = useTranslation();
    const can = useCan();
    const canEdit = can('property_income.edit');
    const restore = () => router.post(route('property-incomes.status', income.id), { status: 'received' }, { preserveScroll: true });

    if (!canEdit && !income.receiptUrl) {
        return null;
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                render={
                    <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={t('finance.propertyIncome.actions.menu', { number: income.number })}
                        className="text-muted-foreground hover:text-foreground data-popup-open:bg-muted data-popup-open:text-foreground"
                    />
                }
            >
                <MoreHorizontalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuGroup>
                    <DropdownMenuLabel className="truncate">{income.number}</DropdownMenuLabel>
                    {canEdit && (
                        <DropdownMenuItem render={<Link href={route('property-incomes.edit', income.id)} />}>
                            <PencilIcon />
                            {t('finance.propertyIncome.actions.edit')}
                        </DropdownMenuItem>
                    )}
                    {income.receiptUrl && (
                        <DropdownMenuItem render={<a href={income.receiptUrl} target="_blank" rel="noreferrer" />}>
                            <ExternalLinkIcon />
                            {t('finance.propertyIncome.actions.receipt')}
                        </DropdownMenuItem>
                    )}
                    {canEdit && income.status === 'cancelled' && (
                        <DropdownMenuItem onClick={restore}>
                            <RotateCcwIcon />
                            {t('finance.propertyIncome.actions.restore')}
                        </DropdownMenuItem>
                    )}
                </DropdownMenuGroup>
                {canEdit && income.status === 'received' && (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onClick={onCancel}>
                            <BanIcon />
                            {t('finance.propertyIncome.actions.cancel')}
                        </DropdownMenuItem>
                    </>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/**
 * The property's income besides rent, such as parking or laundry, laid
 * out like a spreadsheet: the day, the number, what it was with its type,
 * who paid, how, where it stands and the amount, with the total received
 * underneath. A cancelled one is struck through and left out of the
 * total; cash says whether the camp boss has handed it over yet. The menu
 * opens one to correct, shows its receipt, or cancels it (and counts a
 * cancelled one again).
 */
export default function PropertyIncomePanel({ incomes, currency }) {
    const { t, formatDate } = useTranslation();
    const [cancelling, setCancelling] = useState(null);
    const received = incomes.filter((income) => income.status === 'received');
    const total = Math.round(received.reduce((sum, income) => sum + income.amount, 0) * 100) / 100;
    const isCancelled = (income) => income.status === 'cancelled';
    const muted = (income) => isCancelled(income) && 'text-muted-foreground';

    const columns = [
        {
            id: 'date',
            header: t('propertyPayments.sheet.date'),
            cell: (income) => <span className={cn('font-medium tabular-nums', muted(income))}>{formatDate(income.date)}</span>,
        },
        {
            id: 'number',
            header: t('propertyPayments.sheet.number'),
            cell: (income) => <span className="font-mono text-[0.8125rem] text-brand-ink">{income.number}</span>,
        },
        {
            id: 'income',
            header: t('propertyPayments.sheet.income'),
            cell: (income) => {
                const TypeIcon = INCOME_TYPE_ICONS[income.type] ?? CoinsIcon;

                return (
                    <span className={cn('flex max-w-64 items-center gap-1.5', muted(income))} title={income.reference ?? undefined}>
                        <TypeIcon aria-hidden="true" className="size-3.5 shrink-0 text-brand-ink" />
                        <span dir="auto" className="truncate font-medium">
                            {income.title}
                        </span>
                    </span>
                );
            },
        },
        {
            id: 'type',
            header: t('propertyPayments.sheet.type'),
            cell: (income) => <span className="text-foreground/80">{t(`finance.propertyIncome.types.${income.type}`)}</span>,
        },
        {
            id: 'from',
            header: t('propertyPayments.sheet.from'),
            cell: (income) =>
                income.receivedFrom ? (
                    <span dir="auto" title={income.receivedFrom} className="block max-w-48 truncate">
                        {income.receivedFrom}
                    </span>
                ) : (
                    <span className="text-muted-foreground">—</span>
                ),
        },
        {
            id: 'method',
            header: t('propertyPayments.sheet.method'),
            cell: (income) => {
                const Icon = METHOD_ICONS[income.method];

                return (
                    <span className="inline-flex items-center gap-1.5">
                        {Icon && <Icon aria-hidden="true" className="size-3.5 text-muted-foreground" />}
                        {t(`leasing.methods.${income.method}`)}
                    </span>
                );
            },
        },
        {
            id: 'status',
            header: t('propertyPayments.sheet.status'),
            cell: (income) => (
                <span
                    className="flex items-center gap-1.5"
                    title={
                        income.handedOverOn
                            ? t('propertyPayments.receipts.confirmedBy', { name: income.handedOverTo ?? '—', date: formatDate(income.handedOverOn) })
                            : undefined
                    }
                >
                    <PropertyIncomeStatusBadge status={income.status} />
                    {income.status === 'received' && income.method === 'cash' && <HandoverBadge item={income} />}
                </span>
            ),
        },
        {
            id: 'amount',
            header: t('propertyPayments.sheet.amount'),
            align: 'end',
            cell: (income) => (
                <span className={cn('font-semibold tabular-nums', isCancelled(income) && 'font-normal text-muted-foreground line-through')}>
                    <Money value={income.amount} currency={currency} />
                </span>
            ),
        },
    ];

    return (
        <div className="border-t">
            <DataTable
                columns={columns}
                rows={incomes}
                variant="sheet"
                actions={(income) => <IncomeActions income={income} onCancel={() => setCancelling(income)} />}
                totals={{
                    date: (
                        <span className="flex items-baseline gap-1.5">
                            {t('propertyPayments.sheet.totalReceived')}
                            <span className="text-xs font-normal text-muted-foreground">{t('propertyPayments.figures.receipts', { count: received.length })}</span>
                        </span>
                    ),
                    amount: <span className="tabular-nums"><Money value={total} currency={currency} /></span>,
                }}
            />

            {cancelling && <CancelDialog key={cancelling.id} income={cancelling} open onOpenChange={(open) => !open && setCancelling(null)} />}
        </div>
    );
}
