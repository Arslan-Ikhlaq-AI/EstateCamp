import { agreementHref, useChequeLabel } from '@/Components/ChequeSchedule';
import { ChequeStatusBadge } from '@/Components/LeasingBadges';
import { Button } from '@/components/ui/button';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import {
    ArrowDownLeftIcon,
    ArrowRightIcon,
    ArrowUpRightIcon,
    CalendarClockIcon,
    ChartColumnIcon,
    CircleAlertIcon,
    CircleCheckIcon,
    ScaleIcon,
    Undo2Icon,
    WalletCardsIcon,
} from 'lucide-react';
import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, Rectangle, XAxis, YAxis } from 'recharts';

/**
 * Money in (client cheques) in blue and money out (landlord cheques) in
 * gold, across the figures, the chart and the list. Validated as a pair for
 * colour-blind readers in both themes; each is named wherever it is shown.
 */
const SERIES = {
    incoming: 'var(--cash-in)',
    outgoing: 'var(--cash-out)',
};

/** Each figure's tile washed in its own colour, with a solid icon. */
const FIGURE_TONES = {
    incoming: {
        tile: 'from-sky-100 to-sky-50/40 ring-sky-200/80 hover:ring-sky-400/60 dark:from-sky-400/15 dark:to-sky-400/5 dark:ring-sky-400/20',
        icon: 'bg-(--cash-in) text-white shadow-sky-600/30',
        label: 'text-sky-800 dark:text-sky-300',
    },
    outgoing: {
        tile: 'from-amber-100 to-amber-50/40 ring-amber-200/90 hover:ring-amber-400/60 dark:from-amber-400/15 dark:to-amber-400/5 dark:ring-amber-400/20',
        icon: 'bg-amber-500 text-white shadow-amber-500/30',
        label: 'text-amber-800 dark:text-amber-300',
    },
    warning: {
        tile: 'from-orange-100 to-orange-50/40 ring-orange-200/90 hover:ring-orange-400/60 dark:from-orange-400/15 dark:to-orange-400/5 dark:ring-orange-400/20',
        icon: 'bg-orange-500 text-white shadow-orange-500/30',
        label: 'text-orange-800 dark:text-orange-300',
    },
    danger: {
        tile: 'from-red-100 to-red-50/40 ring-red-200/90 hover:ring-red-400/60 dark:from-red-400/15 dark:to-red-400/5 dark:ring-red-400/25',
        icon: 'bg-red-600 text-white shadow-red-600/30',
        label: 'text-red-700 dark:text-red-300',
    },
    clear: {
        tile: 'from-emerald-100 to-emerald-50/40 ring-emerald-200/80 hover:ring-emerald-400/60 dark:from-emerald-400/15 dark:to-emerald-400/5 dark:ring-emerald-400/20',
        icon: 'bg-emerald-600 text-white shadow-emerald-600/30',
        label: 'text-emerald-800 dark:text-emerald-300',
    },
};

function Figure({ icon: Icon, label, value, detail, tone, href }) {
    const colours = FIGURE_TONES[tone];

    return (
        <Link
            href={href}
            className={cn(
                'flex min-w-0 flex-col gap-3 rounded-xl bg-linear-to-br p-3.5 ring-1 transition-[translate,box-shadow] duration-200 outline-none hover:-translate-y-0.5 hover:shadow-[0_14px_26px_-16px_rgb(11_26_92/0.4)] focus-visible:ring-3 focus-visible:ring-ring/50 rtl:bg-linear-to-bl',
                colours.tile,
            )}
        >
            <span className="flex items-center gap-2.5">
                <span aria-hidden="true" className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg shadow-md', colours.icon)}>
                    <Icon className="size-4" />
                </span>
                <span className={cn('min-w-0 text-[0.8125rem] leading-tight font-bold', colours.label)}>{label}</span>
            </span>
            <span className="flex flex-col gap-1">
                <span className="font-display text-[1.25rem] leading-tight font-extrabold tracking-[-0.03em] text-heading tabular-nums">{value}</span>
                <span className="text-xs text-pretty text-slate-600 dark:text-muted-foreground">{detail}</span>
            </span>
        </Link>
    );
}

/** A total of the forecast, its icon in the colour of its columns. */
function Total({ icon: Icon, color, label, value, isNegative = false }) {
    return (
        <div className="flex items-center gap-2.5">
            <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-lg text-white" style={{ backgroundColor: color }}>
                <Icon className="size-4" />
            </span>
            <div className="flex flex-col">
                <dt className="text-xs text-slate-600 dark:text-muted-foreground">{label}</dt>
                <dd className={cn('font-display text-base leading-tight font-extrabold tracking-[-0.02em] tabular-nums', isNegative ? 'text-red-700 dark:text-red-300' : 'text-heading')}>{value}</dd>
            </div>
        </div>
    );
}

/** A heading inside the section: a small icon in the brand blue, the title and what it shows. */
function Heading({ icon: Icon, title, description }) {
    return (
        <div className="flex min-w-0 flex-col gap-0.5">
            <h3 className="flex items-center gap-2 font-display text-[0.9375rem] font-extrabold tracking-[-0.015em] text-heading">
                <Icon aria-hidden="true" className="size-4 text-brand-royal dark:text-brand-cyan" />
                {title}
            </h3>
            <p className="text-xs text-slate-600 dark:text-muted-foreground">{description}</p>
        </div>
    );
}

const toDate = (month) => new Date(`${month}-01T00:00:00`);

/** A month's total as a column, washed lighter towards its foot. */
function Column({ fill, gradient, ...props }) {
    return <Rectangle {...props} fill={`url(#${gradient})`} radius={[5, 5, 0, 0]} />;
}

/**
 * Cheques dated in each of the next 12 months, money in beside money out,
 * the highest column carrying its amount. A table says the same for screen
 * readers.
 */
function ForecastChart({ forecast, currency, labels }) {
    const { locale, dir, isRtl, formatMoney } = useTranslation();
    const intl = LOCALES[locale].intl;
    const isAnimated = useMemo(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);

    const fullMonthFormat = new Intl.DateTimeFormat(intl, { month: 'long', year: 'numeric', numberingSystem: 'latn' });
    const compact = new Intl.NumberFormat(intl, { notation: 'compact', maximumFractionDigits: 1, numberingSystem: 'latn' });

    // Kept between renders, or the columns would grow again each time.
    const data = useMemo(() => {
        const monthFormat = new Intl.DateTimeFormat(intl, { month: 'short' });

        return forecast.map((point) => ({ ...point, label: monthFormat.format(toDate(point.month)) }));
    }, [forecast, intl]);
    const peak = Math.max(...forecast.flatMap((point) => [point.incoming, point.outgoing]));
    const peakKey = forecast.some((point) => point.incoming === peak) ? 'incoming' : 'outgoing';
    const peakIndex = forecast.findIndex((point) => point[peakKey] === peak);

    const config = {
        incoming: { label: labels.incoming, color: SERIES.incoming },
        outgoing: { label: labels.outgoing, color: SERIES.outgoing },
    };

    const renderPeak = ({ x, y, width, index }) =>
        peak > 0 && index === peakIndex ? (
            <text x={x + width / 2} y={y - 8} textAnchor="middle" className="fill-heading text-xs font-bold tabular-nums">
                {compact.format(peak)}
            </text>
        ) : null;

    return (
        <>
            <ChartContainer config={config} dir="ltr" className="aspect-auto h-64 w-full" initialDimension={{ width: 640, height: 256 }}>
                <BarChart accessibilityLayer data={data} margin={{ top: 24, left: 4, right: 4, bottom: 0 }} barGap={2} barCategoryGap="22%" maxBarSize={22}>
                    <defs>
                        {Object.keys(SERIES).map((key) => (
                            <linearGradient key={key} id={`cheques-${key}`} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor={`var(--color-${key})`} />
                                <stop offset="100%" stopColor={`var(--color-${key})`} stopOpacity={0.62} />
                            </linearGradient>
                        ))}
                    </defs>
                    <CartesianGrid vertical={false} strokeDasharray="3 5" />
                    <XAxis dataKey="label" reversed={isRtl} tickLine={false} axisLine={false} tickMargin={10} interval="preserveStartEnd" />
                    <YAxis orientation={isRtl ? 'right' : 'left'} tickLine={false} axisLine={false} width={48} tickCount={4} tickFormatter={(value) => compact.format(value)} />
                    <ChartTooltip
                        cursor={{ fill: 'color-mix(in oklab, var(--color-brand-blue) 8%, transparent)', radius: 8 }}
                        content={
                            <ChartTooltipContent
                                dir={dir}
                                valueFormatter={(value) => formatMoney(value, currency)}
                                labelFormatter={(_, payload) => fullMonthFormat.format(toDate(payload[0].payload.month))}
                            />
                        }
                    />
                    {Object.keys(SERIES).map((key) => (
                        <Bar key={key} dataKey={key} fill={`var(--color-${key})`} shape={<Column gradient={`cheques-${key}`} />} isAnimationActive={isAnimated}>
                            {key === peakKey && <LabelList content={renderPeak} />}
                        </Bar>
                    ))}
                </BarChart>
            </ChartContainer>

            <table className="sr-only">
                <caption>{labels.title}</caption>
                <thead>
                    <tr>
                        <td />
                        <th scope="col">{labels.incoming}</th>
                        <th scope="col">{labels.outgoing}</th>
                    </tr>
                </thead>
                <tbody>
                    {forecast.map((point) => (
                        <tr key={point.month}>
                            <th scope="row">{fullMonthFormat.format(toDate(point.month))}</th>
                            <td>{formatMoney(point.incoming, currency)}</td>
                            <td>{formatMoney(point.outgoing, currency)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </>
    );
}

/**
 * A cheque coming up: its date as a calendar leaf (blue from a client, gold
 * to a landlord, red once late or bounced), the amount and where it stands,
 * then whose it is. Opens its agreement.
 */
function UpcomingCheque({ cheque, currency }) {
    const { t, locale, formatCurrency } = useTranslation();
    const label = useChequeLabel();
    const intl = LOCALES[locale].intl;
    const date = new Date(`${cheque.chequeDate}T00:00:00`);
    const isLate = cheque.status === 'bounced' || cheque.isOverdue;
    const isIncoming = cheque.direction === 'received';
    const Direction = isIncoming ? ArrowDownLeftIcon : ArrowUpRightIcon;
    const Row = cheque.agreement ? Link : 'div';

    return (
        <Row
            {...(cheque.agreement && { href: agreementHref(cheque.agreement) })}
            className={cn(
                'flex h-full min-w-0 items-center gap-3 rounded-xl bg-card p-2.5 ring-1 ring-slate-900/[0.08] outline-none dark:ring-border',
                cheque.agreement &&
                    'transition-[background-color,box-shadow] duration-200 hover:bg-brand-mist/50 hover:shadow-[0_12px_24px_-16px_rgb(11_26_92/0.4)] hover:ring-brand-blue/30 focus-visible:ring-3 focus-visible:ring-ring/50 dark:hover:bg-white/5',
            )}
        >
            <span
                className={cn(
                    'flex size-13 shrink-0 flex-col items-center justify-center rounded-lg',
                    isLate
                        ? 'bg-red-600 text-white shadow-sm shadow-red-600/30'
                        : isIncoming
                          ? 'bg-sky-100 text-sky-900 dark:bg-sky-400/15 dark:text-sky-200'
                          : 'bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200',
                )}
            >
                <span className="font-display text-[1.1875rem] leading-none font-extrabold tabular-nums">{new Intl.DateTimeFormat(intl, { day: 'numeric', numberingSystem: 'latn' }).format(date)}</span>
                <span className="mt-1 text-[0.6875rem] leading-none font-bold">{new Intl.DateTimeFormat(intl, { month: 'short' }).format(date)}</span>
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1 font-display text-[0.9375rem] font-extrabold tracking-[-0.015em] text-heading tabular-nums">
                        <Direction aria-hidden="true" className={cn('size-4 shrink-0', isIncoming ? 'text-(--cash-in)' : 'text-amber-600 dark:text-amber-400')} />
                        <span className="sr-only">{t(`leasing.cheques.forecast.${isIncoming ? 'incoming' : 'outgoing'}`)}</span>
                        <span className="truncate">{formatCurrency(cheque.amount, currency)}</span>
                    </span>
                    <ChequeStatusBadge status={cheque.status} direction={cheque.direction} isOverdue={cheque.isOverdue} chequeStatus={cheque.chequeStatus} settlement={cheque.settlement} />
                </span>
                <span className="truncate text-[0.8125rem] font-medium">
                    <bdi>{cheque.party?.name}</bdi>
                </span>
                <span className="truncate text-xs text-muted-foreground">
                    <bdi>{[label(cheque), cheque.agreement?.number].filter(Boolean).join(' · ')}</bdi>
                </span>
            </span>
        </Row>
    );
}

/**
 * Cheques at a glance: what is late, what comes from clients and goes to
 * landlords in the next month and what bounced; 12 months of money in and
 * out by cheque date; and the cheques coming up.
 */
export default function ChequesOverview({ cheques, currency }) {
    const { t, formatCurrency } = useTranslation();
    const { summary, upcoming, forecast } = cheques;
    const incoming = forecast.reduce((sum, point) => sum + point.incoming, 0);
    const outgoing = forecast.reduce((sum, point) => sum + point.outgoing, 0);
    const net = incoming - outgoing;
    const hasOverdue = summary.overdue.count > 0;
    const hasBounced = summary.bounced.count > 0;

    return (
        <section aria-labelledby="cheques-title" className="@container overflow-hidden rounded-2xl bg-card text-card-foreground shadow-(--elevated-shadow) ring-1 ring-slate-900/[0.06] dark:ring-border">
            <header className="flex items-center gap-3 bg-linear-to-r from-blue-100 via-blue-50 to-sky-50/50 px-4 py-4 sm:px-5 rtl:bg-linear-to-l dark:from-brand-cyan/15 dark:via-brand-cyan/5 dark:to-transparent">
                <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-royal text-white shadow-md shadow-brand-royal/30 dark:bg-brand-cyan dark:text-brand-navy">
                    <WalletCardsIcon className="size-5" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                    <h2 id="cheques-title" className="font-display text-[1.1875rem] font-extrabold tracking-[-0.02em] text-brand-royal dark:text-brand-cyan">
                        {t('leasing.cheques.title')}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-muted-foreground">{t('dashboard.cheques.description')}</p>
                </div>
                <Button size="sm" className="shrink-0 rounded-full px-4 max-sm:size-9 max-sm:p-0" nativeButton={false} render={<Link href={route('cheques.index')} />}>
                    <span className="max-sm:sr-only">{t('leasing.cheques.upcoming.viewAll')}</span>
                    <ArrowRightIcon data-icon="inline-end" className="rtl:rotate-180" />
                </Button>
            </header>

            <div className="flex flex-col gap-6 p-4 sm:p-5">
                <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
                    <Figure
                        icon={hasOverdue ? CircleAlertIcon : CircleCheckIcon}
                        label={t('leasing.cheques.stats.overdue')}
                        value={formatCurrency(summary.overdue.amount, currency)}
                        detail={t('leasing.cheques.stats.overdueDetail', { count: summary.overdue.count })}
                        tone={hasOverdue ? 'warning' : 'clear'}
                        href={route('cheques.index', { direction: ['received'], status: ['pending'], due: ['overdue'] })}
                    />
                    <Figure
                        icon={ArrowDownLeftIcon}
                        label={t('leasing.cheques.stats.upcoming')}
                        value={formatCurrency(summary.upcoming.amount, currency)}
                        detail={t('leasing.cheques.stats.upcomingDetail', { count: summary.upcoming.count })}
                        tone="incoming"
                        href={route('cheques.index', { direction: ['received'], status: ['pending'], due: ['next_30_days'] })}
                    />
                    <Figure
                        icon={ArrowUpRightIcon}
                        label={t('leasing.cheques.stats.dueToPay')}
                        value={formatCurrency(summary.dueToPay.amount, currency)}
                        detail={t('leasing.cheques.stats.dueToPayDetail', { count: summary.dueToPay.count })}
                        tone="outgoing"
                        href={route('cheques.index', { direction: ['issued'], due: ['next_30_days'] })}
                    />
                    <Figure
                        icon={hasBounced ? Undo2Icon : CircleCheckIcon}
                        label={t('leasing.cheques.stats.bounced')}
                        value={formatCurrency(summary.bounced.amount, currency)}
                        detail={hasBounced ? t('leasing.cheques.stats.bouncedDetail', { count: summary.bounced.count }) : t('leasing.cheques.stats.bouncedNone')}
                        tone={hasBounced ? 'danger' : 'clear'}
                        href={route('cheques.index', { status: ['bounced'] })}
                    />
                </div>

                <div className="flex min-w-0 flex-col gap-4 rounded-xl bg-linear-to-b from-brand-mist/80 to-card p-4 ring-1 ring-brand-blue/10 dark:from-white/[0.04] dark:to-transparent dark:ring-border">
                    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
                        <Heading icon={ChartColumnIcon} title={t('leasing.cheques.forecast.title')} description={t('leasing.cheques.forecast.description')} />
                        <dl className="flex flex-wrap gap-x-6 gap-y-3">
                            <Total icon={ArrowDownLeftIcon} color={SERIES.incoming} label={t('leasing.cheques.forecast.incoming')} value={formatCurrency(incoming, currency)} />
                            <Total icon={ArrowUpRightIcon} color={SERIES.outgoing} label={t('leasing.cheques.forecast.outgoing')} value={formatCurrency(outgoing, currency)} />
                            <Total
                                icon={ScaleIcon}
                                color="var(--color-brand-royal)"
                                label={t('leasing.cheques.forecast.net')}
                                value={formatCurrency(net, currency)}
                                isNegative={net < 0}
                            />
                        </dl>
                    </div>
                    <ForecastChart
                        forecast={forecast}
                        currency={currency}
                        labels={{
                            title: t('leasing.cheques.forecast.title'),
                            incoming: t('leasing.cheques.forecast.incoming'),
                            outgoing: t('leasing.cheques.forecast.outgoing'),
                        }}
                    />
                </div>

                <div className="flex min-w-0 flex-col gap-3">
                    <Heading icon={CalendarClockIcon} title={t('leasing.cheques.upcoming.title')} description={t('leasing.cheques.upcoming.description')} />
                    {upcoming.length === 0 ? (
                        <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200/80 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/20">
                            <CircleCheckIcon aria-hidden="true" className="size-4" />
                            {t('leasing.cheques.upcoming.none')}
                        </p>
                    ) : (
                        <ul className="grid grid-cols-1 gap-2.5 @3xl:grid-cols-2">
                            {upcoming.map((cheque) => (
                                <li key={cheque.id} className="min-w-0">
                                    <UpcomingCheque cheque={cheque} currency={currency} />
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>
        </section>
    );
}
