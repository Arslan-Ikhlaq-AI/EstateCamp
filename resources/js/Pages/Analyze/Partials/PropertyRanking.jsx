import ChangeBadge from '@/Components/ChangeBadge';
import DataTable, { TotalsRow } from '@/Components/DataTable';
import { usePeriodLabel } from '@/Components/PeriodFilter';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { TableCell, TableRow } from '@/components/ui/table';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { ArrowUpRightIcon, DoorOpenIcon, ListOrderedIcon, ScaleIcon, TrendingUpIcon, TriangleAlertIcon } from 'lucide-react';
import { useState } from 'react';
import { FilterStrip, loadingClass, useChartFilters } from './chartFilters';
import { LOSS, PROFIT } from './chartParts';

const SPENT = 'var(--cash-out)';

/** How many properties show before "Show all". */
const ROWS_SHOWN = 10;

const marginOf = (figures) => (figures.revenue > 0 ? (figures.net / figures.revenue) * 100 : null);

/** The share of its revenue a property gained or lost against the period before, when it had any. */
const growthOf = (property) => (property.previous?.revenue > 0 ? ((property.revenue - property.previous.revenue) / property.previous.revenue) * 100 : null);

/**
 * Revenue over the period as a line no bigger than the words beside it,
 * its last step marked.
 */
function Sparkline({ values, label }) {
    const { isRtl } = useTranslation();
    const [width, height, edge] = [104, 30, 4];
    const highest = Math.max(...values);

    if (values.length < 2 || highest <= 0) {
        return <span className="text-muted-foreground">—</span>;
    }

    const points = values.map((value, index) => [edge + (index / (values.length - 1)) * (width - edge * 2), height - edge - (value / highest) * (height - edge * 2)]);
    const line = points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' L');
    const [lastX, lastY] = points[points.length - 1];

    return (
        <svg role="img" aria-label={label} width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={cn('overflow-visible', isRtl && '-scale-x-100')}>
            <path d={`M${line} L${lastX},${height - edge} L${edge},${height - edge} Z`} fill="var(--source-contracts)" fillOpacity={0.12} />
            <path d={`M${line}`} fill="none" stroke="var(--source-contracts)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            <circle cx={lastX} cy={lastY} r={3.5} fill="var(--source-contracts)" stroke="var(--card)" strokeWidth={2} />
        </svg>
    );
}

/**
 * Where a property's money went, on one scale for every row: the part
 * spent, then the part kept, or the loss beyond what it earned.
 */
function SpentAndKept({ row, largest }) {
    const { t } = useTranslation();
    const whole = Math.max(row.revenue, row.expenses);

    if (whole <= 0) {
        return <span className="text-muted-foreground">—</span>;
    }

    const parts = [
        { key: 'spent', color: SPENT, amount: Math.min(row.expenses, row.revenue) },
        { key: 'rest', color: row.net < 0 ? LOSS : PROFIT, amount: Math.abs(row.net) },
    ].filter((part) => part.amount > 0);

    return (
        <div role="img" aria-label={t('analyze.ranking.spentAndKept')} className="h-3 w-40">
            <div className="flex h-full gap-0.5" style={{ width: `${Math.max((whole / largest) * 100, 4)}%` }}>
                {parts.map((part) => (
                    <span key={part.key} className="h-full min-w-0.5 rounded-[4px]" style={{ flexGrow: part.amount, flexBasis: 0, backgroundColor: part.color }} />
                ))}
            </div>
        </div>
    );
}

/** One thing worth knowing about the list: what it is, which property, and its figure. */
function Highlight({ icon: Icon, className, label, name, value }) {
    return (
        <li className="flex min-w-0 items-center gap-3 rounded-xl bg-muted/60 px-3.5 py-3 dark:bg-white/[0.04]">
            <span aria-hidden="true" className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', className)}>
                <Icon className="size-[1.125rem]" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-xs text-slate-600 dark:text-muted-foreground">{label}</span>
                <span dir="auto" title={name} className="truncate text-sm font-semibold text-heading rtl:text-right">
                    {name}
                </span>
            </span>
            <span className="font-display text-[0.9375rem] font-extrabold tracking-[-0.02em] text-heading tabular-nums">{value}</span>
        </li>
    );
}

/**
 * Every property side by side, ranked by what matters to the reader: its
 * revenue, profit, how much of its revenue it keeps, or how full it is.
 * The highlights over the table name the property that leads on each and the
 * one that needs a look. Money of no property and the totals close the table.
 * With one property chosen, only its row is left, with the rank it has among
 * all of them.
 */
export default function PropertyRanking({ shared, currency }) {
    const { data, property: chosen, filters, isLoading } = useChartFilters('ranking', shared);
    const { properties, totals, unlinked, period, previousPeriod } = data;
    const { occupancy } = data.charts;
    const { range } = usePeriodLabel();
    const previousLabel = previousPeriod ? range(previousPeriod) : null;
    const { t, formatCurrency, formatPercent } = useTranslation();
    const [sort, setSort] = useState('revenue');
    const [isExpanded, setIsExpanded] = useState(false);
    const paymentsPeriod = period.value || period.default;
    const rateOf = (id) => (occupancy ? ((id === null ? occupancy.all : occupancy.properties[id])?.occupancyRate ?? null) : null);

    const rows = properties.map((property) => ({ ...property, margin: marginOf(property), growth: growthOf(property), occupancy: rateOf(property.id) }));
    const sorts = ['revenue', 'net', 'margin', ...(occupancy ? ['occupancy'] : [])];
    const leader = (key) => rows.filter((row) => row[key] !== null).reduce((top, row) => (top === null || row[key] > top[key] ? row : top), null);
    const ranked = [...rows].sort((a, b) => (b[sort] ?? -Infinity) - (a[sort] ?? -Infinity) || b.revenue - a.revenue).map((row, index) => ({ ...row, rank: index + 1 }));
    const listed = chosen === '' ? ranked : ranked.filter((row) => String(row.id) === chosen);
    const isComparing = properties.length > 1 && chosen === '';
    const largest = Math.max(...rows.map((row) => Math.max(row.revenue, row.expenses)), 1);

    const richest = leader('net');
    const growing = leader('growth');
    const fullest = leader('occupancy');
    const losing = rows.filter((row) => row.net < 0).sort((a, b) => a.net - b.net)[0];
    const emptiest = rows.filter((row) => row.occupancy !== null && row.occupancy < 100).sort((a, b) => a.occupancy - b.occupancy)[0];
    const highlights = [
        richest?.net > 0 && { key: 'net', icon: ScaleIcon, className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300', name: richest.name, value: formatCurrency(richest.net, currency) },
        growing?.growth > 0 && { key: 'growth', icon: TrendingUpIcon, className: 'bg-blue-100 text-brand-royal dark:bg-brand-cyan/15 dark:text-brand-cyan', name: growing.name, value: `+${formatPercent(growing.growth)}` },
        fullest?.occupancy > 0 && { key: 'occupancy', icon: DoorOpenIcon, className: 'bg-sky-100 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300', name: fullest.name, value: formatPercent(fullest.occupancy) },
        losing
            ? { key: 'losing', icon: TriangleAlertIcon, className: 'bg-red-100 text-red-700 dark:bg-red-400/15 dark:text-red-300', name: losing.name, value: formatCurrency(losing.net, currency) }
            : emptiest && { key: 'emptiest', icon: TriangleAlertIcon, className: 'bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300', name: emptiest.name, value: formatPercent(emptiest.occupancy) },
    ].filter(Boolean);

    const amount = (value, detail, isProfit = false) => (
        <span className="flex flex-col">
            <span className={cn('font-semibold tabular-nums', isProfit && value < 0 && 'text-destructive')}>{formatCurrency(value, currency)}</span>
            {detail && <span className="text-xs font-normal text-muted-foreground tabular-nums">{detail}</span>}
        </span>
    );
    const shareOf = (figures) => (totals.revenue > 0 ? t('analyze.ranking.shareOfAll', { percent: formatPercent((figures.revenue / totals.revenue) * 100) }) : null);
    const kept = (figures) => {
        const margin = marginOf(figures);

        return margin === null || margin < 0 ? null : t('analyze.ranking.keeps', { percent: formatPercent(margin) });
    };

    const spent = (figures) => <span className="text-xs font-normal text-muted-foreground tabular-nums">{t('analyze.ranking.spentAmount', { amount: formatCurrency(figures.expenses, currency) })}</span>;

    const columns = [
        {
            id: 'rank',
            header: t('analyze.ranking.rank'),
            className: 'w-12',
            cell: (row) => (
                <span
                    className={cn(
                        'flex size-7 items-center justify-center rounded-lg text-xs font-semibold tabular-nums',
                        row.rank === 1 && row[sort] > 0 ? 'bg-gold/20 text-gold-ink inset-ring inset-ring-gold/40' : 'bg-muted text-muted-foreground',
                    )}
                >
                    {row.rank}
                </span>
            ),
        },
        {
            id: 'property',
            header: t('analyze.ranking.property'),
            cell: (row) => (
                <div className="flex min-w-0 flex-col">
                    <Link href={route('properties.show', row.id)} dir="auto" className="max-w-52 2xl:max-w-72 truncate font-medium underline-offset-4 hover:text-brand-ink hover:underline">
                        {row.name}
                    </Link>
                    <span dir="auto" className="max-w-52 2xl:max-w-72 truncate text-xs text-muted-foreground">
                        {[row.code, row.type].filter(Boolean).join(' · ')}
                    </span>
                </div>
            ),
        },
        { id: 'revenue', header: t('analyze.ranking.revenue'), align: 'end', cell: (row) => amount(row.revenue, shareOf(row)) },
        {
            id: 'trend',
            header: t('analyze.ranking.trend'),
            cell: (row) => (
                <div className="flex flex-col items-start gap-0.5 2xl:flex-row 2xl:items-center 2xl:gap-3">
                    <Sparkline values={row.timeline} label={t('analyze.ranking.trendOf', { name: row.name })} />
                    {row.previous && <ChangeBadge compact current={row.revenue} previous={row.previous.revenue} previousLabel={previousLabel} />}
                </div>
            ),
        },
        { id: 'net', header: t('analyze.ranking.net'), align: 'end', cell: (row) => amount(row.net, kept(row), true) },
        {
            id: 'split',
            header: t('analyze.ranking.spentAndKept'),
            cell: (row) => (
                <div className="flex flex-col gap-1">
                    <SpentAndKept row={row} largest={largest} />
                    {spent(row)}
                </div>
            ),
        },
        ...(occupancy
            ? [
                  {
                      id: 'occupancy',
                      header: t('analyze.ranking.occupancy'),
                      cell: (row) =>
                          row.occupancy === null ? (
                              <span className="text-muted-foreground">—</span>
                          ) : (
                              <div className="flex flex-col-reverse items-start gap-1.5 2xl:flex-row 2xl:items-center 2xl:gap-2.5">
                                  <div aria-hidden="true" className="h-2 w-20 overflow-hidden rounded-full bg-[color-mix(in_oklab,var(--chart-1)_18%,transparent)]">
                                      <div className="h-full rounded-full bg-(--chart-1)" style={{ width: `${row.occupancy}%` }} />
                                  </div>
                                  <span className="text-xs font-semibold text-heading tabular-nums">{formatPercent(row.occupancy)}</span>
                              </div>
                          ),
                  },
              ]
            : []),
        {
            id: 'payments',
            header: <span className="sr-only">{t('analyze.ranking.payments')}</span>,
            align: 'end',
            cell: (row) => (
                <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('analyze.ranking.openPayments', { name: row.name })}
                    nativeButton={false}
                    render={<Link href={route('properties.payments', { property: row.id, period: paymentsPeriod })} />}
                >
                    <ArrowUpRightIcon className="rtl:-scale-x-100" />
                </Button>
            ),
        },
    ];

    const hasUnlinked = chosen === '' && unlinked && (unlinked.revenue !== 0 || unlinked.expenses !== 0);
    const unlinkedCells = {
        property: (
            <span className="flex flex-col">
                <span className="font-medium">{t('analyze.ranking.unlinked')}</span>
                <span className="text-xs text-muted-foreground">{t('analyze.ranking.unlinkedHint')}</span>
            </span>
        ),
        revenue: unlinked && amount(unlinked.revenue, shareOf(unlinked)),
        split: unlinked && spent(unlinked),
        net: unlinked && amount(unlinked.net, null, true),
    };

    return (
        <Card aria-busy={isLoading} className="min-w-0 gap-0 py-0">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b bg-linear-to-b from-blue-50 to-card px-(--card-spacing) py-4 dark:from-blue-400/10">
                <div className="flex min-w-0 flex-1 basis-72 gap-3">
                    <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand-royal text-white shadow-md shadow-brand-royal/30 dark:bg-brand-blue">
                        <ListOrderedIcon className="size-[1.125rem]" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                        <h2 className="font-display text-[1.0625rem] leading-tight font-extrabold tracking-[-0.02em] text-heading">{t('analyze.ranking.title')}</h2>
                        <p className="text-[0.8125rem] leading-snug text-pretty text-slate-600 dark:text-muted-foreground">{t('analyze.ranking.description')}</p>
                    </div>
                </div>
                {properties.length > 1 && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                        <span className="text-[0.8125rem] text-slate-600 dark:text-muted-foreground">{t('analyze.ranking.sortBy')}</span>
                        <ToggleGroup
                            spacing={1}
                            value={[sort]}
                            onValueChange={([value]) => value && setSort(value)}
                            aria-label={t('analyze.ranking.sortBy')}
                            className="rounded-xl bg-card p-1 ring-1 ring-slate-200 dark:bg-muted/60 dark:ring-white/10"
                        >
                            {sorts.map((key) => (
                                <ToggleGroupItem
                                    key={key}
                                    value={key}
                                    className="h-8 rounded-lg px-3 text-[0.8125rem] font-semibold text-slate-600 aria-pressed:bg-brand-royal aria-pressed:text-white aria-pressed:hover:bg-brand-royal aria-pressed:hover:text-white dark:text-muted-foreground dark:aria-pressed:bg-brand-blue dark:aria-pressed:text-white"
                                >
                                    {t(`analyze.ranking.sorts.${key}`)}
                                </ToggleGroupItem>
                            ))}
                        </ToggleGroup>
                    </div>
                )}
            </div>

            <FilterStrip>{filters}</FilterStrip>

            <div className={loadingClass(isLoading)}>
                {isComparing && highlights.length > 0 && (
                    <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,19rem),1fr))] gap-3 border-b px-(--card-spacing) py-4">
                        {highlights.map(({ key, ...highlight }) => (
                            <Highlight key={key} label={t(`analyze.ranking.highlights.${key}`)} {...highlight} />
                        ))}
                    </ul>
                )}

                <DataTable
                    columns={columns}
                    rows={isExpanded ? listed : listed.slice(0, ROWS_SHOWN)}
                    footer={
                        <>
                            {hasUnlinked && (
                                <TableRow className="hover:bg-transparent">
                                    {columns.map((column, index) => (
                                        <TableCell key={column.id} className={cn('py-3', index === 0 && 'ps-4 sm:ps-5 lg:ps-6', column.align === 'end' && 'text-end')}>
                                            {unlinkedCells[column.id] ?? null}
                                        </TableCell>
                                    ))}
                                </TableRow>
                            )}
                            {properties.length > 1 && (
                                <TotalsRow
                                    columns={columns}
                                    values={{
                                        property: t('analyze.ranking.total'),
                                        revenue: formatCurrency(totals.revenue, currency),
                                        trend: (
                                            <div className="flex flex-col items-start gap-0.5 2xl:flex-row 2xl:items-center 2xl:gap-3">
                                                <Sparkline values={totals.timeline} label={t('analyze.ranking.trendOf', { name: t('analyze.ranking.total') })} />
                                                {totals.previous && <ChangeBadge compact current={totals.revenue} previous={totals.previous.revenue} previousLabel={previousLabel} />}
                                            </div>
                                        ),
                                        split: spent(totals),
                                        net: amount(totals.net, kept(totals), true),
                                        occupancy: rateOf(null) === null ? null : <span className="tabular-nums">{formatPercent(rateOf(null))}</span>,
                                    }}
                                />
                            )}
                        </>
                    }
                />

                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t px-(--card-spacing) py-3.5">
                    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-[0.8125rem] text-slate-600 dark:text-muted-foreground">
                        {[
                            ['spent', SPENT],
                            ['kept', PROFIT],
                            ['lost', LOSS],
                        ].map(([key, color]) => (
                            <li key={key} className="flex items-center gap-2">
                                <span aria-hidden="true" className="size-2.5 rounded-full" style={{ backgroundColor: color }} />
                                {t(`analyze.ranking.legend.${key}`)}
                            </li>
                        ))}
                    </ul>
                    {listed.length > ROWS_SHOWN && (
                        <Button variant="outline" size="sm" onClick={() => setIsExpanded((expanded) => !expanded)}>
                            {isExpanded ? t('analyze.ranking.showFewer') : t('analyze.ranking.showAll', { count: ranked.length })}
                        </Button>
                    )}
                </div>
            </div>
        </Card>
    );
}
