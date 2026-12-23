import { useBreadcrumbs } from '@/Components/HeaderBreadcrumbs';
import { MoneyText } from '@/Components/Money';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { ArrowDownLeftIcon, ArrowUpRightIcon, HandCoinsIcon, HourglassIcon, WalletIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

/**
 * Each headline figure in its own colour: a solid icon square, a soft
 * tinted tile, the label in the darker shade.
 */
const HEADLINE_TONES = {
    emerald: {
        tile: 'bg-emerald-50/80 ring-emerald-200/80 dark:bg-emerald-400/[0.07] dark:ring-emerald-400/20',
        icon: 'bg-emerald-600 text-white shadow-emerald-600/30',
        label: 'text-emerald-700 dark:text-emerald-300',
    },
    amber: {
        tile: 'bg-amber-50/80 ring-amber-200/90 dark:bg-amber-400/[0.07] dark:ring-amber-400/20',
        icon: 'bg-amber-500 text-white shadow-amber-500/30',
        label: 'text-amber-700 dark:text-amber-300',
    },
    royal: {
        tile: 'bg-blue-50/80 ring-blue-200/80 dark:bg-brand-cyan/[0.07] dark:ring-brand-cyan/20',
        icon: 'bg-brand-royal text-white shadow-brand-royal/30 dark:bg-brand-cyan dark:text-brand-navy',
        label: 'text-brand-royal dark:text-brand-cyan',
    },
    red: {
        tile: 'bg-red-50/80 ring-red-200/80 dark:bg-red-400/[0.07] dark:ring-red-400/20',
        icon: 'bg-red-600 text-white shadow-red-600/30',
        label: 'text-red-700 dark:text-red-300',
    },
    violet: {
        tile: 'bg-violet-50/80 ring-violet-200/80 dark:bg-violet-400/[0.07] dark:ring-violet-400/20',
        icon: 'bg-violet-600 text-white shadow-violet-600/30',
        label: 'text-violet-700 dark:text-violet-300',
    },
};

/**
 * One headline figure of the period: its icon beside the label and the amount.
 */
function Headline({ icon: Icon, tone, label, detail, value }) {
    const colours = HEADLINE_TONES[tone];

    return (
        <div title={detail} className={cn('flex min-w-0 items-center gap-3 rounded-xl px-3 py-2.5 ring-1 ring-inset', colours.tile)}>
            <span aria-hidden="true" className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg shadow-sm', colours.icon)}>
                <Icon className="size-4" strokeWidth={2.5} />
            </span>
            <dt className={cn('min-w-0 truncate text-[0.875rem] font-bold', colours.label)}>{label}</dt>
            <dd className="ms-auto shrink-0 font-display text-lg font-extrabold tracking-[-0.02em] text-heading tabular-nums">
                {value}
            </dd>
        </div>
    );
}

/**
 * The top of a property's payments page, as one white card: the brand
 * wallet tile, the page's name, the property it belongs to and the buttons
 * that add money in or out; under them the period's headlines from `summary`: money in,
 * money out, what is still to receive from the clients, and the camp boss's cash still to hand
 * over. Under the card, the `children` (the switch between payments in and
 * out, and the period) sit on a white bar that sticks right under the top
 * bar, square at the top once stuck, so they are always in reach. The trail from the dashboard shows in the
 * top bar, as `breadcrumbs`.
 */
export default function PaymentsHeader({ breadcrumbs, title, property, summary, periodLabel, currency, actions, children }) {
    const { t, formatCurrency } = useTranslation();
    useBreadcrumbs(breadcrumbs);
    const words = (key) => t(`propertyPayments.headline.${key}`);
    const money = (amount) => <MoneyText currency={currency} text={(format) => `${amount < 0 ? '−' : ''}${format(Math.abs(amount))}`} />;
    // Still owed to the property: contract cheques not cashed yet, short-term cheques waiting at the bank and short-term rent unpaid.
    const toReceive = Math.round((summary.cheques.waiting.amount + summary.bank.chequesWaiting.amount + summary.cash.toCollect) * 100) / 100;
    const isOwed = summary.campBoss.toHandOver < 0;
    const sentinel = useRef(null);
    const [isStuck, setIsStuck] = useState(false);

    useEffect(() => {
        if (!sentinel.current || typeof IntersectionObserver === 'undefined') {
            return undefined;
        }

        // The top bar is 4.25rem tall; once the marker passes under it, the bar has stuck.
        const observer = new IntersectionObserver(([entry]) => setIsStuck(!entry.isIntersecting && entry.boundingClientRect.top < entry.rootBounds.top + 1), {
            rootMargin: '-68px 0px 0px 0px',
        });
        observer.observe(sentinel.current);

        return () => observer.disconnect();
    }, []);

    return (
        <>
            <header className="relative isolate overflow-hidden rounded-2xl bg-card shadow-(--elevated-shadow) ring-1 ring-slate-200/80 dark:ring-white/10">
                {/* A soft wash of the brand blue in the far corner, as on the website's cards. */}
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -end-24 -top-32 -z-10 size-[22rem] rounded-full bg-[radial-gradient(closest-side,rgb(37_84_199/0.13),transparent)] dark:bg-[radial-gradient(closest-side,rgb(28_181_224/0.12),transparent)]"
                />
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -start-20 -bottom-40 -z-10 size-[22rem] rounded-full bg-[radial-gradient(closest-side,rgb(28_181_224/0.08),transparent)]"
                />

                <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                    <div className="flex min-w-0 items-center gap-3.5">
                        <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-md shadow-brand-royal/30">
                            <WalletIcon className="size-6" strokeWidth={1.9} />
                        </span>
                        <div className="flex min-w-0 flex-col">
                            <h1 className="truncate font-display text-[1.375rem] leading-tight font-extrabold tracking-[-0.03em] text-heading sm:text-[1.5rem]">
                                {title}
                                <span className="text-muted-foreground/50"> · </span>
                                <Link
                                    href={route('properties.show', property.id)}
                                    dir="auto"
                                    className="font-serif text-[1.08em] font-normal tracking-normal text-brand-royal italic underline-offset-4 hover:underline dark:text-brand-cyan"
                                >
                                    {property.name}
                                </Link>
                            </h1>
                        </div>
                    </div>
                    {actions && <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">{actions}</div>}
                </div>

                <div className="border-t border-slate-200/70 bg-slate-50/60 px-4 py-3 sm:px-5 dark:border-white/10 dark:bg-white/[0.02]">
                    <dl aria-label={t('propertyPayments.headline.label', { period: periodLabel })} className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
                        <Headline icon={ArrowDownLeftIcon} tone="emerald" label={words('income')} value={money(summary.income.total)} />
                        <Headline icon={ArrowUpRightIcon} tone="amber" label={words('expenses')} value={money(summary.expenses.total)} />
                        <Headline icon={HourglassIcon} tone="royal" label={words('toReceive')} detail={words('toReceiveDetail')} value={money(toReceive)} />
                        <Headline
                            icon={HandCoinsIcon}
                            tone={isOwed ? 'red' : 'violet'}
                            label={words(isOwed ? 'cashOwed' : 'cash')}
                            detail={
                                summary.campBoss.kept > 0
                                    ? t('propertyPayments.headline.cashKeptDetail', { amount: formatCurrency(summary.campBoss.kept, currency) })
                                    : null
                            }
                            value={money(Math.abs(summary.campBoss.toHandOver))}
                        />
                    </dl>
                </div>
            </header>

            {/* Marks where the bar starts, so it knows when it has stuck under the top bar. */}
            <div ref={sentinel} aria-hidden="true" className="-mt-5 h-0" />
            <div
                className={cn(
                    'sticky top-[4.25rem] z-10 flex flex-col gap-2 bg-card p-1.5 shadow-[0_12px_32px_-16px_rgb(30_64_175/0.28)] ring-1 ring-slate-200/90 transition-[border-radius] sm:flex-row sm:items-center sm:justify-between dark:ring-white/10',
                    isStuck ? 'rounded-b-2xl' : 'rounded-2xl',
                )}
            >
                {children}
            </div>
        </>
    );
}
