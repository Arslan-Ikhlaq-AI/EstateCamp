import { Button } from '@/components/ui/button';
import {
    Card,
    CardAction,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import {
    Empty,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from '@/components/ui/empty';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { ArrowRightIcon, CircleCheckIcon, HandCoinsIcon } from 'lucide-react';
import TitleIcon from './TitleIcon';

/**
 * The clients with the largest unpaid balances, largest first, each with a
 * meter against the biggest balance and how much of it is overdue.
 */
export default function TopDebtors({ debtors, currency, className }) {
    const { t, formatMoney, formatNumber } = useTranslation();
    const largest = Math.max(...debtors.map((debtor) => debtor.balance), 1);

    return (
        <Card className={className}>
            <CardHeader>
                <CardTitle className="flex items-center gap-2.5 text-[1.0625rem] font-extrabold tracking-[-0.02em] text-heading">
                    <TitleIcon icon={HandCoinsIcon} tone="orange" />
                    {t('dashboard.debtors.title')}
                </CardTitle>
                <CardDescription className="ps-[2.875rem]">{t('dashboard.debtors.description')}</CardDescription>
                <CardAction>
                    <Button variant="soft" size="icon-sm" className="rounded-full" nativeButton={false} aria-label={t('dashboard.debtors.all')} render={<Link href={route('invoices.index')} />}>
                        <ArrowRightIcon className="rtl:rotate-180" />
                    </Button>
                </CardAction>
            </CardHeader>
            <CardContent>
                {debtors.length === 0 ? (
                    <Empty className="p-4">
                        <EmptyHeader>
                            <EmptyMedia variant="icon">
                                <CircleCheckIcon />
                            </EmptyMedia>
                            <EmptyTitle>{t('dashboard.debtors.empty')}</EmptyTitle>
                        </EmptyHeader>
                    </Empty>
                ) : (
                    <ol className="-mx-1.5 flex flex-col gap-1">
                        {debtors.map((debtor, index) => (
                            <li key={debtor.id}>
                                <Link
                                    href={route('clients.show', debtor.id)}
                                    className="group/debtor flex items-center gap-3 rounded-xl p-1.5 outline-none transition-colors hover:bg-brand-mist/70 focus-visible:ring-3 focus-visible:ring-ring/50 dark:hover:bg-white/5"
                                >
                                    <span
                                        className={cn(
                                            'flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold tabular-nums',
                                            index === 0 ? 'bg-amber-500 text-white shadow-sm shadow-amber-500/30 dark:bg-amber-400 dark:text-amber-950' : 'bg-blue-50 text-brand-royal ring-1 ring-brand-blue/15 dark:bg-brand-cyan/10 dark:text-brand-cyan dark:ring-brand-cyan/20',
                                        )}
                                    >
                                        {formatNumber(index + 1)}
                                    </span>
                                    <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                                        <span className="flex items-baseline justify-between gap-2">
                                            <span className="truncate text-sm font-semibold text-heading group-hover/debtor:text-brand-royal dark:group-hover/debtor:text-brand-cyan" dir="auto">{debtor.name}</span>
                                            <span className="shrink-0 text-sm font-bold text-heading tabular-nums">{formatMoney(debtor.balance, currency)}</span>
                                        </span>
                                        <span className="h-1.5 overflow-hidden rounded-full bg-muted">
                                            <span
                                                className="block h-full rounded-full bg-linear-to-r from-brand-cyan to-chart-1 transition-[width] duration-700 rtl:bg-linear-to-l"
                                                style={{ width: `${(debtor.balance / largest) * 100}%` }}
                                            />
                                        </span>
                                        <span className={cn('text-xs', debtor.overdue > 0 ? 'font-medium text-destructive' : 'text-muted-foreground')}>
                                            {debtor.overdue > 0
                                                ? t('dashboard.debtors.overdue', { amount: formatMoney(debtor.overdue, currency) })
                                                : t('dashboard.debtors.notDue')}
                                        </span>
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ol>
                )}
            </CardContent>
        </Card>
    );
}
