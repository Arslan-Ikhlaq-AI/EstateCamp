import DataTable, { TotalsRow } from '@/Components/DataTable';
import { ToneBadge } from '@/Components/LeasingBadges';
import { SortMenu } from '@/Components/ListToolbar';
import { usePeriodLabel } from '@/Components/PeriodFilter';
import ReportLayout, { Amount, ReportSection, useAmountFormat } from '@/Components/ReportLayout';
import StatCard from '@/Components/StatCard';
import { useListQuery } from '@/hooks/use-list-query';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import axios from 'axios';
import { ArrowDownLeftIcon, ArrowUpRightIcon, CalendarClockIcon, FileKeyIcon, FileSignatureIcon, ScaleIcon, WrenchIcon } from 'lucide-react';
import { AmountRange, ButtonsField, DateRange, FilterCard, FiguresHeading, MenuField, NothingFound, PAGE_SIZES, PeriodField, PropertyField, ReportDownload, ReportPages, SearchField, ToggleField, headingLine, inWords } from './Partials/ReportKit';

const NO_FILTERS = { period: '', property: '', direction: '', dates: 'running', min: '', max: '' };
const DEFAULTS = { search: '', kind: [], state: [], sort: 'start', order: 'desc', perPage: PAGE_SIZES[0], ...NO_FILTERS };
const FACETS = ['kind', 'state'];
const RELOADED = ['prepared', 'period', 'facets', 'totals', 'agreements'];

const KIND_ICONS = { contract: FileSignatureIcon, short_term: CalendarClockIcon, head_lease: FileKeyIcon, maintenance: WrenchIcon };
const STATE_TONES = { running: 'success', ending: 'warning', upcoming: 'primary', ended: 'info', terminated: 'danger', draft: 'muted' };

/**
 * The contracts report: every contract the filters leave, with clients and
 * those the company pays on, under what they come to altogether, ending
 * with the calculation by kind of contract.
 */
export default function Contracts({ company, ...props }) {
    const { t } = useTranslation();

    if (company === null) {
        return <ReportLayout title={t('reports.contracts.title')} description={t('reports.contracts.description')} icon={FileSignatureIcon} company={null} />;
    }

    return <Report company={company} {...props} />;
}

function Report({ company, prepared, period, filters, properties, facets, totals, agreements, downloadLimit }) {
    const { t, formatCurrency, formatDate, formatNumber } = useTranslation();
    const { full } = usePeriodLabel();
    const amount = useAmountFormat();
    const list = useListQuery({ routeName: 'reports.contracts', filters, defaults: DEFAULTS, facetKeys: FACETS, only: RELOADED, resetTo: NO_FILTERS });
    const { query, search, visit, reset, isLoading } = list;

    const title = t('reports.contracts.title');
    const currency = company.currency;
    const amountsIn = t('reports.common.amountsIn', { currency });
    const total = t('reports.common.total');
    const preparedLine = t('reports.common.prepared', { date: formatDate(prepared.date), time: prepared.time, name: prepared.by });
    const isFiltered = search !== '' || FACETS.some((key) => query[key].length > 0) || Object.entries(NO_FILTERS).some(([key, value]) => query[key] !== value);
    const name = (group, value) => t(`reports.contracts.${group}.${value}`);
    const header = (id) => t(`reports.contracts.columns.${id}`);
    const isPartOfTime = period.from !== null;
    const isBothWays = totals.in.count > 0 && totals.out.count > 0;
    const oneWay = isBothWays ? null : totals.in.count > 0 ? totals.in : totals.out;
    const kept = totals.in.monthly - totals.out.monthly;
    const hasKind = (kind) => totals.kinds.some((row) => row.kind === kind);

    const applied = inWords([
        [t('finance.overview.property.label'), properties.find((property) => String(property.id) === filters.property)?.name ?? t('finance.overview.property.all')],
        isPartOfTime && [t('reports.contracts.filters.dates'), t(`reports.contracts.filters.${filters.dates}`)],
        [t('reports.contracts.filters.kind'), filters.kind.map((kind) => name('kinds', kind)).join(', ')],
        [t('reports.contracts.filters.direction'), filters.direction && name('directions', filters.direction)],
        [t('reports.contracts.filters.state'), filters.state.map((state) => name('states', state)).join(', ')],
        [t('reports.contracts.filters.min'), filters.min && amount(Number(filters.min))],
        [t('reports.contracts.filters.max'), filters.max && amount(Number(filters.max))],
        [t('reports.payments.filters.search'), filters.search],
    ]);
    const notes = [hasKind('short_term') && t('reports.contracts.listNote'), hasKind('maintenance') && t('reports.contracts.perVisitNote')].filter(Boolean);

    const money = (id, className) => ({
        id,
        header: header(id),
        align: 'end',
        cell: (row) => (row[id] === null ? <span className="text-muted-foreground">—</span> : <Amount value={row[id]} className={className} />),
    });
    const number = (id) => ({ id, header: header(id), align: 'end', cell: (row) => <span className="tabular-nums">{row[id] ? formatNumber(row[id]) : '—'}</span> });

    const columns = [
        {
            id: 'number',
            header: header('number'),
            cell: (row) => {
                const Icon = KIND_ICONS[row.kind];

                return (
                    <div className="flex min-w-0 items-center gap-3">
                        <span
                            className={cn(
                                'hidden size-9 shrink-0 items-center justify-center rounded-lg 2xl:flex print:hidden',
                                row.direction === 'in' ? 'bg-blue-50 text-brand-royal dark:bg-brand-cyan/10 dark:text-brand-cyan' : 'bg-warning/12 text-warning',
                            )}
                        >
                            <Icon className="size-4" />
                        </span>
                        <div className="flex min-w-0 flex-col">
                            <Link href={row.href} className="font-medium whitespace-nowrap underline-offset-4 hover:text-brand-ink hover:underline">
                                {row.number}
                            </Link>
                            <span className="text-xs whitespace-nowrap text-muted-foreground">
                                {name('kinds', row.kind)} · {name('directions', row.direction)}
                            </span>
                        </div>
                    </div>
                );
            },
        },
        {
            id: 'party',
            header: header('party'),
            cell: (row) => (
                <div className="flex min-w-0 flex-col">
                    <span dir="auto" className="max-w-40 truncate 2xl:max-w-56">
                        {row.party ?? '—'}
                    </span>
                    {row.properties.length > 0 && (
                        <span dir="auto" title={row.properties.join(', ')} className="max-w-40 truncate text-xs text-muted-foreground 2xl:max-w-56">
                            {row.properties.join(', ')}
                        </span>
                    )}
                </div>
            ),
        },
        {
            id: 'dates',
            header: header('dates'),
            cell: (row) => (
                <div className="flex flex-col whitespace-nowrap tabular-nums">
                    <span>{formatDate(row.startsOn)}</span>
                    <span className="text-xs text-muted-foreground">{row.endsOn ? formatDate(row.endsOn) : t('reports.contracts.noEnd')}</span>
                </div>
            ),
        },
        { id: 'state', header: header('state'), cell: (row) => <ToneBadge tone={STATE_TONES[row.state]}>{name('states', row.state)}</ToneBadge> },
        number('units'),
        money('monthly'),
        money('value', 'font-medium'),
        ...(isPartOfTime ? [money('movedInPeriod')] : []),
        money('moved'),
        money('left', 'font-semibold'),
        {
            id: 'next',
            header: header('next'),
            align: 'end',
            className: 'print:hidden',
            cell: (row) =>
                row.next ? (
                    <div className="flex flex-col whitespace-nowrap tabular-nums">
                        <span>{amount(row.next.amount)}</span>
                        <span className={cn('text-xs', row.next.date < prepared.date ? 'font-medium text-destructive' : 'text-muted-foreground')}>
                            {formatDate(row.next.date)}
                            {row.next.date < prepared.date && ` · ${t('reports.contracts.late')}`}
                        </span>
                    </div>
                ) : (
                    <span className="text-muted-foreground">—</span>
                ),
        },
    ];

    const moneyIds = ['monthly', 'value', ...(isPartOfTime ? ['movedInPeriod'] : []), 'moved', 'left'];
    const calculationColumns = [
        {
            id: 'kind',
            header: header('kind'),
            cell: (row) => {
                const Icon = KIND_ICONS[row.kind];

                return (
                    <span className="flex items-center gap-2 font-medium whitespace-nowrap">
                        <Icon className="size-4 text-muted-foreground" />
                        {name('kinds', row.kind)}
                    </span>
                );
            },
        },
        { id: 'direction', header: header('direction'), cell: (row) => name('directions', row.direction) },
        number('count'),
        number('running'),
        { ...money('monthly'), header: header('monthlyNow') },
        ...moneyIds.slice(1).map((id) => money(id)),
    ];
    const sumsRow = (label, sums) => ({ kind: label, count: formatNumber(sums.count), running: formatNumber(sums.running), ...Object.fromEntries(moneyIds.map((id) => [id, amount(sums[id])])) });
    const difference = Object.fromEntries(moneyIds.map((id) => [id, totals.in[id] - totals.out[id]]));
    const signed = (value) => <span className={cn(value < 0 && 'text-destructive')}>{amount(value)}</span>;

    const load = async () => {
        const { data } = await axios.get(route('reports.contracts.download'), { params: route().params });
        const sums = (row) => [row.count, row.running, ...moneyIds.map((id) => row[id])];
        // [id, its share of the PDF's page, type]: 0 leaves a column to the spreadsheet.
        const shape = [
            ['number', 12],
            ['party', 17],
            ['kind', 9],
            ['direction', 0],
            [null, 0],
            ['startsOn', 9, 'date'],
            ['endsOn', 9, 'date'],
            ['state', 9],
            ['howPaid', 0],
            ['units', 0, 'count'],
            ['people', 0, 'count'],
            ['monthly', 8.5, 'amount'],
            ['value', 10.5, 'amount'],
            ['movedInPeriod', 0, 'amount'],
            ['moved', 10.5, 'amount'],
            ['left', 10.5, 'amount'],
            ['next', 0, 'date'],
            ['nextAmount', 0, 'amount'],
        ];
        const footing = (label, sums) => [label, '', '', '', '', null, null, '', '', sums.units ?? null, null, sums.monthly, sums.value, sums.movedInPeriod, sums.moved, sums.left, null, null];
        // Under the list, per month is what the lines above add up to, whether in force today or not.
        const listed = (sums, of) => ({ ...sums, monthly: data.rows.filter(of).reduce((sum, row) => sum + row.monthly, 0) });
        const listedIn = listed(totals.in, (row) => row.direction === 'in');
        const listedOut = listed(totals.out, (row) => row.direction === 'out');

        return [
            {
                name: title,
                columns: shape.map(([id, width, type]) => ({ header: id ? header(id) : t('reports.common.columns.property'), width, type })),
                rows: data.rows.map((row) => [
                    row.number,
                    row.party,
                    name('kinds', row.kind),
                    name('directions', row.direction),
                    row.properties.join(', '),
                    row.startsOn,
                    row.endsOn,
                    name('states', row.state),
                    row.isPaidPerVisit ? t('reports.contracts.perVisit') : row.paymentsPerYear,
                    row.units,
                    row.people,
                    row.monthly,
                    row.value,
                    row.movedInPeriod,
                    row.moved,
                    row.left,
                    row.next?.date ?? null,
                    row.next?.amount ?? null,
                ]),
                // What is received and what is paid are never added together.
                totals: oneWay ? footing(total, listed(oneWay, () => true)) : null,
            },
            {
                name: t('reports.kit.finalCalculation'),
                columns: [{ header: header('kind') }, { header: header('direction') }, { header: header('count'), type: 'count' }, { header: header('running'), type: 'count' }, ...moneyIds.map((id) => ({ header: header(id === 'monthly' ? 'monthlyNow' : id), type: 'amount' }))],
                rows: [
                    ...totals.kinds.map((row) => [name('kinds', row.kind), name('directions', row.direction), ...sums(row)]),
                    ...(isBothWays ? [[t('reports.contracts.totalIn'), '', ...sums(totals.in)], [t('reports.contracts.totalOut'), '', ...sums(totals.out)]] : []),
                ],
                totals: oneWay ? [total, '', ...sums(oneWay)] : [t('reports.contracts.difference'), '', null, null, ...moneyIds.map((id) => difference[id])],
                inPdf: isBothWays
                    ? [
                          headingLine('', t('reports.kit.finalCalculation')),
                          ...totals.kinds.map((row) =>
                              footing(
                                  name('kinds', row.kind),
                                  listed(row, (agreement) => agreement.kind === row.kind),
                              ),
                          ),
                          footing(t('reports.contracts.totalIn'), listedIn),
                          footing(t('reports.contracts.totalOut'), listedOut),
                          footing(t('reports.contracts.difference'), { ...difference, monthly: listedIn.monthly - listedOut.monthly }),
                      ]
                    : undefined,
            },
        ];
    };

    return (
        <ReportLayout
            title={title}
            description={t('reports.contracts.description')}
            icon={FileSignatureIcon}
            routeName="reports.contracts"
            company={company}
            prepared={prepared}
            period={period}
            actions={
                <ReportDownload
                    fileName={`contracts-${period.from ? `${period.from}_${period.to}` : 'all-time'}`}
                    title={title}
                    company={company}
                    covers={full(period)}
                    preparedLine={preparedLine}
                    notes={[applied, amountsIn, ...notes]}
                    figures={[
                        { label: t('reports.contracts.stats.count'), value: formatNumber(totals.count) },
                        { label: t('reports.contracts.stats.inMonthly'), value: formatCurrency(totals.in.monthly, currency) },
                        { label: t('reports.contracts.stats.outMonthly'), value: formatCurrency(totals.out.monthly, currency) },
                        { label: t('reports.contracts.stats.kept'), value: formatCurrency(kept, currency) },
                    ]}
                    rowCount={totals.count}
                    limit={downloadLimit}
                    load={load}
                />
            }
            toolbar={
                <FilterCard
                    isFiltered={isFiltered}
                    onReset={reset}
                    choices={
                        <>
                            <ButtonsField
                                label={t('reports.contracts.filters.kind')}
                                options={facets.kind.map((option) => ({ ...option, label: name('kinds', option.value), icon: KIND_ICONS[option.value] }))}
                                selected={query.kind}
                                onChange={(kind) => visit({ kind })}
                            />
                            <ToggleField
                                label={t('reports.contracts.filters.direction')}
                                options={[{ value: 'all', label: t('reports.kit.all') }, ...['in', 'out'].map((value) => ({ value, label: name('directions', value) }))]}
                                value={query.direction || 'all'}
                                onChange={(value) => visit({ direction: value === 'all' ? '' : value })}
                            />
                            {isPartOfTime && (
                                <ToggleField
                                    label={t('reports.contracts.filters.dates')}
                                    options={['running', 'started', 'ended'].map((value) => ({ value, label: t(`reports.contracts.filters.${value}`) }))}
                                    value={query.dates}
                                    onChange={(dates) => visit({ dates })}
                                />
                            )}
                        </>
                    }
                >
                    <PeriodField period={period} onChange={(value) => visit({ period: value })} />
                    <DateRange period={period} onChange={(value) => visit({ period: value })} />
                    <PropertyField properties={properties} chosen={query.property} onChange={(property) => visit({ property })} />
                    <AmountRange min={query.min} max={query.max} onChange={visit} minLabel={t('reports.contracts.filters.min')} maxLabel={t('reports.contracts.filters.max')} />
                    <MenuField
                        label={t('reports.contracts.filters.state')}
                        anyLabel={t('reports.contracts.filters.anyState')}
                        options={facets.state.map((option) => ({ ...option, label: name('states', option.value) }))}
                        selected={query.state}
                        onChange={(state) => visit({ state })}
                    />
                    <SearchField id="contracts-report-search" list={list} placeholder={t('reports.contracts.filters.searchPlaceholder')} />
                </FilterCard>
            }
        >
            <p className="hidden text-sm print:block">{applied}</p>

            <div aria-busy={isLoading} className={cn('flex flex-col gap-6 transition-opacity lg:gap-8', isLoading && 'opacity-60')}>
                {totals.count > 0 && (
                    <section aria-labelledby="contracts-summary" className="flex flex-col gap-4">
                        <FiguresHeading id="contracts-summary" title={t('reports.kit.overallSummary')} covers={full(period)} preparedLine={preparedLine} />
                        <div className="grid gap-3 min-[430px]:grid-cols-2 sm:gap-4 xl:grid-cols-4 print:grid-cols-4">
                            <StatCard
                                icon={FileSignatureIcon}
                                tone="violet"
                                label={t('reports.contracts.stats.count')}
                                value={formatNumber(totals.count)}
                                detail={t('reports.contracts.stats.countDetail', { running: formatNumber(totals.in.running + totals.out.running), ending: formatNumber(totals.in.ending + totals.out.ending) })}
                            />
                            <StatCard
                                icon={ArrowDownLeftIcon}
                                tone="success"
                                label={t('reports.contracts.stats.inMonthly')}
                                value={formatCurrency(totals.in.monthly, currency)}
                                detail={t('reports.contracts.stats.monthlyDetail', { count: formatNumber(totals.in.running) })}
                            />
                            <StatCard
                                icon={ArrowUpRightIcon}
                                tone="gold"
                                label={t('reports.contracts.stats.outMonthly')}
                                value={formatCurrency(totals.out.monthly, currency)}
                                detail={t('reports.contracts.stats.monthlyDetail', { count: formatNumber(totals.out.running) })}
                            />
                            <StatCard
                                icon={ScaleIcon}
                                tone={kept < 0 ? 'warning' : 'primary'}
                                label={t('reports.contracts.stats.kept')}
                                value={formatCurrency(kept, currency)}
                                detail={t(kept < 0 ? 'reports.contracts.stats.keptShort' : 'reports.contracts.stats.keptDetail')}
                            />
                        </div>
                    </section>
                )}

                <ReportSection
                    title={t('reports.contracts.sections.list')}
                    description={[amountsIn, ...notes].join(' ')}
                    flush={totals.count > 0}
                    action={
                        <SortMenu
                            options={['start', 'end', 'monthly', 'value', 'left', 'party'].map((value) => ({ value, label: name('sorts', value) }))}
                            sort={query.sort}
                            direction={query.order}
                            onSortChange={(sort, order) => visit({ sort, order })}
                        />
                    }
                >
                    {totals.count > 0 ? (
                        <>
                            <DataTable columns={columns} rows={agreements.data} rowKey="key" />
                            <ReportPages paginator={agreements} list={list} />
                        </>
                    ) : (
                        <NothingFound onReset={reset}>{t('reports.contracts.empty')}</NothingFound>
                    )}
                </ReportSection>

                {totals.count > 0 && (
                    <ReportSection title={t('reports.kit.finalCalculation')} description={`${t('reports.contracts.calculationNote')} ${amountsIn}`} flush>
                        <DataTable
                            columns={calculationColumns}
                            rows={totals.kinds}
                            rowKey="kind"
                            footer={
                                oneWay ? (
                                    <TotalsRow columns={calculationColumns} values={sumsRow(total, oneWay)} />
                                ) : (
                                    <>
                                        <TotalsRow columns={calculationColumns} values={sumsRow(t('reports.contracts.totalIn'), totals.in)} />
                                        <TotalsRow columns={calculationColumns} values={sumsRow(t('reports.contracts.totalOut'), totals.out)} />
                                        <TotalsRow columns={calculationColumns} values={{ kind: t('reports.contracts.difference'), ...Object.fromEntries(moneyIds.map((id) => [id, signed(difference[id])])) }} />
                                    </>
                                )
                            }
                        />
                    </ReportSection>
                )}
            </div>
        </ReportLayout>
    );
}
