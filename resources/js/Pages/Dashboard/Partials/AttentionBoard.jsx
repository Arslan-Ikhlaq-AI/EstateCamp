import { AlertPulse } from '@/Components/VisitSchedule';
import { Button } from '@/components/ui/button';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { ArrowRightIcon, BellRingIcon, ChevronDownIcon, ChevronRightIcon, CircleCheckIcon, FileSignatureIcon, FolderClockIcon, WalletCardsIcon } from 'lucide-react';
import { useState } from 'react';

// Items each column shows before "Show all": the most urgent one, so the page stays calm.
const SHOWN = 1;

/**
 * Each column in its own colour, so it is found at a glance. Red and amber
 * are kept for how urgent an item is.
 */
const COLUMNS = {
    cheques: {
        icon: WalletCardsIcon,
        header: 'from-blue-100/90 to-blue-50/30 dark:from-brand-cyan/15 dark:to-transparent',
        tile: 'bg-brand-royal text-white shadow-brand-royal/30 dark:bg-brand-cyan dark:text-brand-navy',
        title: 'text-brand-royal dark:text-brand-cyan',
        more: 'cheques.index',
    },
    contracts: {
        icon: FileSignatureIcon,
        header: 'from-violet-100/90 to-violet-50/30 dark:from-violet-400/15 dark:to-transparent',
        tile: 'bg-violet-600 text-white shadow-violet-600/30',
        title: 'text-violet-700 dark:text-violet-300',
    },
    others: {
        icon: FolderClockIcon,
        header: 'from-cyan-100/90 to-cyan-50/30 dark:from-cyan-400/15 dark:to-transparent',
        tile: 'bg-cyan-600 text-white shadow-cyan-600/30',
        title: 'text-cyan-800 dark:text-cyan-300',
    },
};

/** How urgent an item is: red is late or nearly so, amber is soon, blue is coming up. */
const SEVERITIES = {
    critical: {
        row: 'bg-red-50/80 ring-red-200 hover:bg-red-50 hover:ring-red-400/70 dark:bg-red-400/[0.08] dark:ring-red-400/25',
        tile: 'bg-red-600 text-white shadow-sm shadow-red-600/30',
        action: 'bg-red-600 text-white',
        timing: 'font-bold text-red-700 dark:text-red-300',
        chip: 'bg-red-600 text-white shadow-sm shadow-red-600/25',
    },
    warning: {
        row: 'bg-amber-50/60 ring-amber-200/90 hover:bg-amber-50 hover:ring-amber-400/70 dark:bg-amber-400/[0.06] dark:ring-amber-400/20',
        tile: 'bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300',
        action: 'bg-amber-200/80 text-amber-900 dark:bg-amber-400/20 dark:text-amber-200',
        timing: 'font-semibold text-amber-800 dark:text-amber-300',
        chip: 'bg-amber-200/80 text-amber-900 dark:bg-amber-400/20 dark:text-amber-200',
    },
    info: {
        row: 'bg-card ring-slate-900/[0.08] hover:bg-brand-mist/50 hover:ring-brand-blue/30 dark:ring-border dark:hover:bg-white/5',
        tile: 'bg-blue-50 text-brand-royal dark:bg-brand-cyan/10 dark:text-brand-cyan',
        action: 'bg-blue-100/80 text-brand-royal dark:bg-brand-cyan/15 dark:text-brand-cyan',
        timing: 'font-medium text-slate-600 dark:text-muted-foreground',
        chip: 'bg-blue-100/80 text-brand-royal dark:bg-brand-cyan/15 dark:text-brand-cyan',
    },
};

/**
 * One thing to act on: what it is and whose, its amount when it is a
 * cheque, then what to do about it in two or three words and how late or
 * how near it is. The whole row opens the page to do it on.
 */
function AttentionRow({ item, currency }) {
    const { t, formatCurrency } = useTranslation();
    const tone = SEVERITIES[item.severity];
    const Icon = item.icon;

    return (
        <Link
            href={item.url}
            className={cn(
                'group/row flex min-w-0 items-start gap-3 rounded-xl px-3 py-2.5 ring-1 outline-none transition-[background-color,box-shadow] duration-200 hover:shadow-[0_12px_24px_-16px_rgb(11_26_92/0.4)] focus-visible:ring-3 focus-visible:ring-ring/50',
                tone.row,
            )}
        >
            <span aria-hidden="true" className={cn('mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg', tone.tile)}>
                <Icon className="size-4" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex min-w-0 items-baseline justify-between gap-3">
                    <span className="truncate text-sm font-semibold text-heading">
                        <bdi>{item.title}</bdi>
                    </span>
                    {item.amount !== undefined && (
                        <span className="shrink-0 font-display text-[0.8125rem] font-extrabold tracking-[-0.01em] text-heading tabular-nums">{formatCurrency(item.amount, currency)}</span>
                    )}
                </span>
                <span className="truncate text-xs text-slate-600 dark:text-muted-foreground">
                    <bdi>{item.details.filter(Boolean).join(' · ')}</bdi>
                </span>
                <span className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    {item.action && (
                        <span className={cn('inline-flex h-6 items-center gap-1 rounded-full ps-2.5 pe-1.5 text-xs font-bold', tone.action)}>
                            {t(`dashboard.attention.actions.${item.action}`)}
                            <ChevronRightIcon aria-hidden="true" className="size-3.5 transition-transform group-hover/row:translate-x-0.5 rtl:rotate-180 rtl:group-hover/row:-translate-x-0.5" />
                        </span>
                    )}
                    {item.timing && <span className={cn('text-xs tabular-nums', tone.timing)}>{item.timing}</span>}
                </span>
            </span>
        </Link>
    );
}

function AttentionColumn({ column, currency }) {
    const { t, formatNumber } = useTranslation();
    const [isExpanded, setIsExpanded] = useState(false);
    const { icon: Icon, ...colours } = COLUMNS[column.key];
    const shown = isExpanded ? column.items : column.items.slice(0, SHOWN);

    return (
        <section aria-label={t(`dashboard.attention.${column.key}.title`)} className="flex min-w-0 flex-col overflow-hidden rounded-2xl bg-card shadow-(--elevated-shadow) ring-1 ring-slate-900/[0.06] dark:ring-border">
            <header className={cn('flex items-center gap-3 bg-linear-to-b px-4 py-3.5', colours.header)}>
                <span aria-hidden="true" className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl shadow-md', colours.tile)}>
                    <Icon className="size-[1.125rem]" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                    <h3 className={cn('truncate font-display text-[0.9375rem] font-extrabold tracking-[-0.015em]', colours.title)}>{t(`dashboard.attention.${column.key}.title`)}</h3>
                    <p className="truncate text-xs text-slate-600 dark:text-muted-foreground">{t(`dashboard.attention.${column.key}.description`)}</p>
                </div>
                <span className={cn('font-display text-[1.375rem] leading-none font-extrabold tabular-nums', column.counts.critical > 0 ? 'text-red-600 dark:text-red-400' : 'text-heading')}>
                    {formatNumber(column.total)}
                </span>
            </header>

            {column.total === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-1.5 px-4 py-6 text-center">
                    <CircleCheckIcon aria-hidden="true" className="size-7 text-emerald-500" />
                    <p className="text-sm font-semibold text-heading">{t('dashboard.attention.clear')}</p>
                    <p className="text-xs text-muted-foreground">{t(`dashboard.attention.${column.key}.clear`)}</p>
                </div>
            ) : (
                <div className="flex flex-1 flex-col gap-3 p-3">
                    <ul className="flex flex-col gap-2">
                        {shown.map((item) => (
                            <li key={item.id}>
                                <AttentionRow item={item} currency={currency} />
                            </li>
                        ))}
                    </ul>
                    {column.items.length <= SHOWN && (
                        <p className="hidden h-8 items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground @4xl:flex">
                            <CircleCheckIcon aria-hidden="true" className="size-4 text-emerald-500" />
                            {t('dashboard.attention.nothingElse')}
                        </p>
                    )}
                    {column.items.length > SHOWN && (
                        <div className="mt-auto flex flex-wrap items-center justify-center gap-2">
                            <Button variant="soft" size="sm" className="rounded-full px-4" onClick={() => setIsExpanded(!isExpanded)} aria-expanded={isExpanded}>
                                {isExpanded ? t('dashboard.attention.showLess') : t('dashboard.attention.showAll', { count: column.items.length })}
                                <ChevronDownIcon data-icon="inline-end" className={isExpanded ? 'rotate-180' : undefined} />
                            </Button>
                            {column.total > column.items.length && colours.more && (
                                <Button variant="ghost" size="sm" className="rounded-full px-4" nativeButton={false} render={<Link href={route(colours.more)} />}>
                                    {t('dashboard.attention.openAll', { count: column.total })}
                                    <ArrowRightIcon data-icon="inline-end" className="rtl:rotate-180" />
                                </Button>
                            )}
                        </div>
                    )}
                </div>
            )}
        </section>
    );
}

/**
 * What needs acting on now, across the dashboard in three columns: cheques
 * late or nearly due, contracts ending, and everything else (documents,
 * visits, leave, rooms), each with what to do about it. What is most urgent
 * comes first, in red. Hidden when nothing needs attention; the header's
 * bell says so instead.
 */
export default function AttentionBoard({ attention, currency }) {
    const { t, formatNumber } = useTranslation();
    const { columns, counts, total } = attention;

    if (total === 0) {
        return null;
    }

    return (
        <section id="attention" aria-labelledby="attention-title" className="@container flex scroll-mt-24 flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                <div className="flex min-w-0 items-center gap-3">
                    <span
                        aria-hidden="true"
                        className={cn(
                            'relative flex size-10 shrink-0 items-center justify-center rounded-xl text-white shadow-md',
                            counts.critical > 0 ? 'bg-red-600 shadow-red-600/30' : 'bg-amber-500 shadow-amber-500/30',
                        )}
                    >
                        <BellRingIcon className="size-5" />
                        {counts.critical > 0 && <AlertPulse className="absolute -end-1 -top-1 rounded-full ring-2 ring-background" />}
                    </span>
                    <div className="flex min-w-0 flex-col">
                        <h2 id="attention-title" className="font-display text-[1.1875rem] font-extrabold tracking-[-0.02em] text-heading">
                            {t('dashboard.attention.title')}
                        </h2>
                        <p className="text-sm text-muted-foreground">{t('dashboard.attention.description')}</p>
                    </div>
                </div>
                <ul className="flex flex-wrap items-center gap-2">
                    {Object.keys(SEVERITIES)
                        .filter((severity) => counts[severity] > 0)
                        .map((severity) => (
                            <li key={severity} className={cn('inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[0.8125rem] font-bold tabular-nums', SEVERITIES[severity].chip)}>
                                {formatNumber(counts[severity])}
                                <span className="font-semibold">{t(`dashboard.attention.severity.${severity}`)}</span>
                            </li>
                        ))}
                </ul>
            </div>

            {/* Level with each other until one is opened; then the rest keep their own height. */}
            <div className={cn('grid grid-cols-1 gap-4 has-[button[aria-expanded=true]]:items-start', columns.length === 3 ? '@4xl:grid-cols-3' : columns.length === 2 && '@2xl:grid-cols-2')}>
                {columns.map((column) => (
                    <AttentionColumn key={column.key} column={column} currency={currency} />
                ))}
            </div>
        </section>
    );
}
