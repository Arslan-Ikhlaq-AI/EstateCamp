import DataTable, { TotalsRow } from '@/Components/DataTable';
import { ToneBadge } from '@/Components/LeasingBadges';
import { SortMenu } from '@/Components/ListToolbar';
import { usePeriodLabel } from '@/Components/PeriodFilter';
import { MonthlyAreaChart } from '@/Components/ReportCharts';
import ReportLayout, { Amount, Figures, ReportEmpty, ReportSection, ShareBar, useAmountFormat } from '@/Components/ReportLayout';
import StatCard from '@/Components/StatCard';
import { useListQuery } from '@/hooks/use-list-query';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import axios from 'axios';
import { BedDoubleIcon, Building2Icon, CalendarCheckIcon, CoinsIcon, DoorClosedIcon, StoreIcon, UsersRoundIcon } from 'lucide-react';
import { AmountRange, ButtonsField, DateRange, FilterCard, FiguresHeading, MenuField, NothingFound, PAGE_SIZES, PeriodField, PropertyField, ReportDownload, ReportPages, SearchField, headingLine, inWords } from './Partials/ReportKit';

const NO_FILTERS = { period: '', property: '', min: '', max: '' };
const DEFAULTS = { search: '', kind: [], state: [], agreement: [], sort: 'unit', order: 'asc', perPage: PAGE_SIZES[0], ...NO_FILTERS };
const FACETS = ['kind', 'state', 'agreement'];
const RELOADED = ['prepared', 'period', 'measured', 'facets', 'summary', 'kinds', 'byProperty', 'clients', 'trend', 'units'];

const KINDS = { room: { icon: BedDoubleIcon, routeName: 'rooms.show' }, shop: { icon: StoreIcon, routeName: 'shops.show' }, apartment: { icon: Building2Icon, routeName: 'apartments.show' } };
const STATE_TONES = { occupied: 'success', vacant: 'warning', out_of_service: 'muted' };

/**
 * The occupancy report: how full the rooms, shops and apartments are, every
 * one of them with who has it, then by property and client, ending with the
 * calculation by kind of unit. The filters under the list's own heading
 * narrow only the list.
 */
export default function Occupancy({ company, ...props }) {
    const { t } = useTranslation();

    if (company === null) {
        return <ReportLayout title={t('reports.occupancy.title')} description={t('reports.occupancy.description')} icon={BedDoubleIcon} company={null} />;
    }

    return <Report company={company} {...props} />;
}

function Report({ company, prepared, period, measured, filters, properties, facets, summary, kinds, byProperty, clients, trend, units, downloadLimit }) {
    const { t, formatCurrency, formatDate, formatNumber, formatPercent } = useTranslation();
    const { full } = usePeriodLabel();
    const amount = useAmountFormat();
    const list = useListQuery({ routeName: 'reports.occupancy', filters, defaults: DEFAULTS, facetKeys: FACETS, only: RELOADED, resetTo: NO_FILTERS });
    const { query, search, visit, reset, isLoading } = list;

    const title = t('reports.occupancy.title');
    const currency = company.currency;
    const amountsIn = t('reports.common.amountsIn', { currency });
    const total = t('reports.common.total');
    const preparedLine = t('reports.common.prepared', { date: formatDate(prepared.date), time: prepared.time, name: prepared.by });
    const isFiltered = search !== '' || FACETS.some((key) => query[key].length > 0) || Object.keys(NO_FILTERS).some((key) => query[key] !== '');
    const isPartOfTime = period.from !== null;
    const onDay = t('reports.occupancy.on', { date: formatDate(measured.on) });
    const covers = [full(period), onDay].join(' · ');
    const header = (id) => t(`reports.occupancy.columns.${id}`);
    const kindName = (kind) => t(`reports.occupancy.kinds.${kind}`);
    const stateName = (state) => t(`reports.occupancy.states.${state}`);
    const agreementName = (kind) => t(`reports.contracts.kinds.${kind}`);
    const rate = (value) => (value === null ? '—' : formatPercent(value));
    const people = Math.round(summary.people);

    const applied = inWords([
        [t('finance.overview.property.label'), properties.find((property) => String(property.id) === filters.property)?.name ?? t('finance.overview.property.all')],
        [t('reports.occupancy.filters.kind'), filters.kind.map(kindName).join(', ')],
        [t('reports.occupancy.filters.state'), filters.state.map(stateName).join(', ')],
        [t('reports.occupancy.filters.agreement'), filters.agreement.map(agreementName).join(', ')],
        [t('reports.occupancy.filters.min'), filters.min && amount(Number(filters.min))],
        [t('reports.occupancy.filters.max'), filters.max && amount(Number(filters.max))],
        [t('reports.payments.filters.search'), filters.search],
    ]);

    const place = (row) => [row.block && `${header('block')} ${row.block}`, row.floor !== null && row.floor !== undefined && row.floor !== '' && `${header('floor')} ${row.floor}`].filter(Boolean).join(' · ');
    const unitColumns = [
        {
            id: 'unit',
            header: header('unit'),
            cell: (row) => {
                const { icon: Icon, routeName } = KINDS[row.kind];

                return (
                    <div className="flex min-w-0 items-center gap-3">
                        <span className="hidden size-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-brand-royal 2xl:flex dark:bg-brand-cyan/10 dark:text-brand-cyan print:hidden">
                            <Icon className="size-4" />
                        </span>
                        <div className="flex min-w-0 flex-col">
                            <Link href={route(routeName, row.id)} dir="auto" className="font-medium whitespace-nowrap underline-offset-4 hover:text-brand-ink hover:underline">
                                {t(`reports.occupancy.kind.${row.kind}`)} {row.number}
                            </Link>
                            {place(row) && <span className="text-xs whitespace-nowrap text-muted-foreground">{place(row)}</span>}
                        </div>
                    </div>
                );
            },
        },
        {
            id: 'property',
            header: t('reports.common.columns.property'),
            cell: (row) => (
                <span dir="auto" className="block max-w-40 truncate 2xl:max-w-56">
                    {row.property}
                </span>
            ),
        },
        { id: 'state', header: header('state'), cell: (row) => <ToneBadge tone={STATE_TONES[row.state]}>{stateName(row.state)}</ToneBadge> },
        {
            id: 'client',
            header: header('client'),
            cell: ({ agreement, state }) =>
                agreement ? (
                    <div className="flex min-w-0 flex-col">
                        <span dir="auto" className="max-w-40 truncate 2xl:max-w-56">
                            {agreement.client ?? '—'}
                        </span>
                        <span className="text-xs whitespace-nowrap text-muted-foreground">
                            {agreement.number} · {agreementName(agreement.kind)}
                        </span>
                    </div>
                ) : (
                    <span className="text-muted-foreground">{state === 'occupied' ? t('reports.occupancy.noClient') : '—'}</span>
                ),
        },
        {
            id: 'until',
            header: header('until'),
            cell: ({ agreement }) => <span className="whitespace-nowrap tabular-nums">{agreement ? (agreement.endsOn ? formatDate(agreement.endsOn) : t('reports.contracts.noEnd')) : <span className="text-muted-foreground">—</span>}</span>,
        },
        ...(isPartOfTime
            ? [
                  {
                      id: 'days',
                      header: header('days'),
                      align: 'end',
                      cell: (row) => <span className="whitespace-nowrap tabular-nums">{t('reports.occupancy.daysOf', { days: formatNumber(row.daysLet), total: formatNumber(row.days) })}</span>,
                  },
              ]
            : []),
        { id: 'rent', header: header('rent'), align: 'end', cell: (row) => <Amount value={row.rent ?? 0} className={cn('font-medium', row.state !== 'occupied' && 'font-normal text-muted-foreground')} /> },
    ];

    const count = (id, value, className) => ({ id, header: header(id), align: 'end', cell: (row) => <span className={cn('tabular-nums', className)}>{formatNumber(value(row))}</span> });
    const occupancyColumns = [
        count('total', (row) => row.total),
        count('occupied', (row) => row.occupied, 'font-medium'),
        count('vacant', (row) => row.available),
        count('outOfService', (row) => row.outOfService),
        {
            id: 'rate',
            header: header('rate'),
            className: 'w-44',
            cell: (row) =>
                row.occupancyRate === null ? (
                    <span className="text-muted-foreground">—</span>
                ) : (
                    <div className="flex items-center gap-2">
                        <ShareBar value={row.occupancyRate} max={100} />
                        <span className="w-12 text-end text-xs font-medium tabular-nums">{formatPercent(row.occupancyRate)}</span>
                    </div>
                ),
        },
        ...(isPartOfTime ? [{ id: 'periodRate', header: header('periodRate'), align: 'end', cell: (row) => <span className="tabular-nums">{rate(row.periodRate)}</span> }] : []),
        { id: 'rentNow', header: header('rentNow'), align: 'end', cell: (row) => <Amount value={row.rent} className="font-medium" /> },
        { id: 'lostRent', header: header('lostRent'), align: 'end', cell: (row) => <Amount value={row.lostRent} /> },
    ];
    const occupancyTotals = {
        total: formatNumber(summary.total),
        occupied: formatNumber(summary.occupied),
        vacant: formatNumber(summary.available),
        outOfService: formatNumber(summary.outOfService),
        rate: rate(summary.occupancyRate),
        periodRate: rate(summary.periodRate),
        rentNow: amount(summary.rent),
        lostRent: amount(summary.lostRent),
    };
    const propertyColumns = [
        {
            id: 'property',
            header: t('reports.common.columns.property'),
            cell: (row) => (
                <Link href={route('properties.show', row.id)} className="flex flex-col items-start underline-offset-4 hover:text-brand-ink hover:underline">
                    <span dir="auto" className="font-medium">
                        {row.name}
                    </span>
                    <span className="text-xs text-muted-foreground">{row.code}</span>
                </Link>
            ),
        },
        ...occupancyColumns,
    ];
    const kindColumns = [
        {
            id: 'kind',
            header: header('kind'),
            cell: (row) => {
                const { icon: Icon } = KINDS[row.kind];

                return (
                    <span className="flex items-center gap-2 font-medium">
                        <Icon className="size-4 text-muted-foreground" />
                        {kindName(row.kind)}
                    </span>
                );
            },
        },
        ...occupancyColumns,
    ];
    const clientColumns = [
        {
            id: 'client',
            header: header('client'),
            cell: (row) => (
                <span dir="auto" className="font-medium">
                    {row.name ?? '—'}
                </span>
            ),
        },
        count('agreements', (row) => row.agreements),
        count('units', (row) => row.units),
        count('people', (row) => row.people),
        { id: 'rentNow', header: header('rentNow'), align: 'end', cell: (row) => <Amount value={row.rent} className="font-medium" /> },
    ];
    const clientSum = (key) => clients.reduce((sum, row) => sum + row[key], 0);

    const load = async () => {
        const { data } = await axios.get(route('reports.occupancy.download'), { params: route().params });
        const sums = (row) => [row.total, row.occupied, row.available, row.outOfService, rate(row.occupancyRate), ...(isPartOfTime ? [rate(row.periodRate)] : []), row.rent, row.lostRent];
        const sumColumns = [...['total', 'occupied', 'vacant', 'outOfService'].map((id) => ({ header: header(id), type: 'count' })), { header: header('rate') }, ...(isPartOfTime ? [{ header: header('periodRate') }] : []), ...['rentNow', 'lostRent'].map((id) => ({ header: header(id), type: 'amount' }))];
        const line = (label, row) => [label, '', '', '', '', t('reports.summary.occupancyDetail', { occupied: formatNumber(row.occupied), total: formatNumber(row.total), rate: rate(row.occupancyRate) }), '', '', null, null, null, row.rent];

        return [
            {
                name: t('reports.occupancy.sections.units'),
                columns: [
                    { header: header('unit'), width: 9 },
                    { header: t('reports.common.columns.property'), width: 17 },
                    { header: header('kind'), width: 8 },
                    { header: header('block'), width: 0 },
                    { header: header('floor'), width: 0 },
                    { header: header('client'), width: 20 },
                    { header: header('agreement'), width: 13 },
                    { header: header('state'), width: 10 },
                    { header: header('until'), width: 9, type: 'date' },
                    { header: header('days'), width: isPartOfTime ? 7 : 0, type: 'count' },
                    { header: header('daysTotal'), width: 0, type: 'count' },
                    { header: header('rent'), width: 11, type: 'amount' },
                ],
                rows: data.rows.map((row) => [
                    row.number,
                    row.property,
                    t(`reports.occupancy.kind.${row.kind}`),
                    row.block ?? '',
                    row.floor === null || row.floor === undefined ? '' : String(row.floor),
                    row.agreement?.client ?? (row.state === 'occupied' ? t('reports.occupancy.noClient') : ''),
                    row.agreement?.number ?? '',
                    stateName(row.state),
                    row.agreement?.endsOn ?? null,
                    row.daysLet,
                    row.days,
                    row.rent,
                ]),
                totals: null,
            },
            { name: t('reports.occupancy.sections.properties'), columns: [{ header: t('reports.common.columns.property') }, ...sumColumns], rows: byProperty.map((row) => [row.name, ...sums(row)]), totals: [total, ...sums(summary)] },
            {
                name: t('reports.occupancy.sections.clients'),
                columns: [{ header: header('client') }, ...['agreements', 'units', 'people'].map((id) => ({ header: header(id), type: 'count' })), { header: header('rentNow'), type: 'amount' }],
                rows: clients.map((row) => [row.name, row.agreements, row.units, row.people, row.rent]),
                totals: [total, clientSum('agreements'), clientSum('units'), clientSum('people'), clientSum('rent')],
            },
            {
                name: t('reports.kit.finalCalculation'),
                columns: [{ header: header('kind') }, ...sumColumns],
                rows: kinds.map((row) => [kindName(row.kind), ...sums(row)]),
                totals: [total, ...sums(summary)],
                inPdf: [headingLine('', t('reports.kit.finalCalculation')), ...kinds.map((row) => line(kindName(row.kind), row)), line(total, summary)],
            },
        ];
    };

    return (
        <ReportLayout
            title={title}
            description={t('reports.occupancy.description')}
            icon={BedDoubleIcon}
            routeName="reports.occupancy"
            company={company}
            prepared={prepared}
            period={period}
            actions={
                <ReportDownload
                    fileName={`occupancy-${period.from ? `${period.from}_${period.to}` : 'all-time'}`}
                    title={title}
                    company={company}
                    covers={covers}
                    preparedLine={preparedLine}
                    notes={[applied, amountsIn]}
                    figures={[
                        { label: t('reports.occupancy.stats.occupied'), value: `${formatNumber(summary.occupied)} / ${formatNumber(summary.total)}` },
                        { label: header('rate'), value: rate(summary.occupancyRate) },
                        { label: t('reports.occupancy.stats.vacant'), value: formatNumber(summary.available) },
                        { label: t('reports.occupancy.stats.rent'), value: formatCurrency(summary.rent, currency) },
                    ]}
                    rowCount={units.total}
                    limit={downloadLimit}
                    load={load}
                />
            }
            toolbar={
                <FilterCard
                    isFiltered={isFiltered}
                    onReset={reset}
                    choices={
                        <ButtonsField
                            label={t('reports.occupancy.filters.kind')}
                            options={Object.entries(KINDS).map(([value, { icon }]) => ({ value, label: kindName(value), icon }))}
                            selected={query.kind}
                            onChange={(kind) => visit({ kind })}
                        />
                    }
                >
                    <PeriodField period={period} onChange={(value) => visit({ period: value })} />
                    <DateRange period={period} onChange={(value) => visit({ period: value })} />
                    <PropertyField properties={properties} chosen={query.property} onChange={(property) => visit({ property })} />
                </FilterCard>
            }
        >
            <p className="hidden text-sm print:block">{applied}</p>

            <div aria-busy={isLoading} className={cn('flex flex-col gap-6 transition-opacity lg:gap-8', isLoading && 'opacity-60')}>
                <section aria-labelledby="occupancy-summary" className="flex flex-col gap-4">
                    <FiguresHeading id="occupancy-summary" title={t('reports.kit.overallSummary')} covers={covers} preparedLine={preparedLine} />
                    <div className="grid gap-3 min-[430px]:grid-cols-2 sm:gap-4 xl:grid-cols-4 print:grid-cols-4">
                        <StatCard
                            icon={BedDoubleIcon}
                            tone="success"
                            label={t('reports.occupancy.stats.occupied')}
                            value={formatNumber(summary.occupied)}
                            meter={summary.occupancyRate ?? 0}
                            detail={t('reports.occupancy.stats.occupiedDetail', { total: formatNumber(summary.total), rate: rate(summary.occupancyRate) })}
                        />
                        <StatCard
                            icon={DoorClosedIcon}
                            tone="warning"
                            label={t('reports.occupancy.stats.vacant')}
                            value={formatNumber(summary.available)}
                            detail={t('reports.occupancy.stats.vacantDetail', { count: summary.outOfService })}
                        />
                        {isPartOfTime ? (
                            <StatCard
                                icon={CalendarCheckIcon}
                                tone="violet"
                                label={t('reports.occupancy.stats.period')}
                                value={rate(summary.periodRate)}
                                detail={t('reports.occupancy.stats.periodDetail', { count: summary.letInPeriod })}
                            />
                        ) : (
                            <StatCard icon={UsersRoundIcon} tone="violet" label={t('reports.occupancy.movements.people')} value={formatNumber(people)} detail={onDay} />
                        )}
                        <StatCard
                            icon={CoinsIcon}
                            label={t('reports.occupancy.stats.rent')}
                            value={formatCurrency(summary.rent, currency)}
                            detail={t('reports.occupancy.stats.rentDetail', { amount: formatCurrency(summary.lostRent, currency) })}
                        />
                    </div>
                </section>

                <ReportSection
                    title={t('reports.occupancy.sections.units')}
                    description={`${t('reports.occupancy.sections.unitsDescription', { date: formatDate(measured.on) })} ${amountsIn}`}
                    flush
                    action={
                        <SortMenu
                            options={['unit', 'rent', ...(isPartOfTime ? ['days'] : [])].map((value) => ({ value, label: t(`reports.occupancy.sorts.${value}`) }))}
                            sort={query.sort}
                            direction={query.order}
                            onSortChange={(sort, order) => visit({ sort, order })}
                        />
                    }
                >
                    <div className="grid items-start gap-x-6 gap-y-5 border-b px-4 pb-5 sm:px-5 md:grid-cols-2 lg:px-6 2xl:grid-cols-4 print:hidden">
                        <MenuField
                            label={t('reports.occupancy.filters.state')}
                            anyLabel={t('reports.kit.all')}
                            options={facets.state.map((option) => ({ ...option, label: stateName(option.value) }))}
                            selected={query.state}
                            onChange={(state) => visit({ state })}
                        />
                        <MenuField
                            label={t('reports.occupancy.filters.agreement')}
                            anyLabel={t('reports.kit.all')}
                            options={facets.agreement.map((option) => ({ ...option, label: agreementName(option.value) }))}
                            selected={query.agreement}
                            onChange={(agreement) => visit({ agreement })}
                        />
                        <AmountRange min={query.min} max={query.max} onChange={visit} minLabel={t('reports.occupancy.filters.min')} maxLabel={t('reports.occupancy.filters.max')} />
                        <SearchField id="occupancy-report-search" list={list} placeholder={t('reports.occupancy.filters.searchPlaceholder')} />
                    </div>
                    {units.total > 0 ? (
                        <>
                            <DataTable columns={unitColumns} rows={units.data} rowKey="key" />
                            <ReportPages paginator={units} list={list} />
                        </>
                    ) : (
                        <div className="px-4 pt-5 sm:px-5 lg:px-6">
                            <NothingFound onReset={reset}>{t('reports.occupancy.empty')}</NothingFound>
                        </div>
                    )}
                </ReportSection>

                {byProperty.length > 1 && (
                    <ReportSection title={t('reports.occupancy.sections.properties')} description={`${onDay}. ${amountsIn}`} flush>
                        <DataTable columns={propertyColumns} rows={byProperty} footer={<TotalsRow columns={propertyColumns} values={{ property: total, ...occupancyTotals }} />} />
                    </ReportSection>
                )}

                <div className={cn('grid gap-6', isPartOfTime && 'xl:grid-cols-3 print:grid-cols-3')}>
                    <ReportSection title={t('reports.occupancy.sections.trend')} className={cn(isPartOfTime && 'xl:col-span-2 print:col-span-2')}>
                        <MonthlyAreaChart data={trend} series={[{ key: 'occupied', label: header('occupied'), color: 'var(--cash-in)' }]} compactAxis={false} />
                    </ReportSection>
                    {isPartOfTime && (
                        <ReportSection title={t('reports.occupancy.sections.movements')} description={t('reports.occupancy.sections.movementsDescription')}>
                            <Figures
                                columns={2}
                                items={[
                                    { label: t('reports.occupancy.movements.newlyLet'), value: formatNumber(summary.newlyLet) },
                                    { label: t('reports.occupancy.movements.freed'), value: formatNumber(summary.freed) },
                                    { label: t('reports.occupancy.movements.people'), value: formatNumber(people), detail: onDay },
                                    { label: t('reports.occupancy.movements.clients'), value: formatNumber(clients.length), detail: onDay },
                                ]}
                            />
                        </ReportSection>
                    )}
                </div>

                <ReportSection title={t('reports.occupancy.sections.clients')} description={`${t('reports.occupancy.sections.clientsDescription')} ${amountsIn}`} flush={clients.length > 0}>
                    {clients.length > 0 ? (
                        <DataTable
                            columns={clientColumns}
                            rows={clients}
                            footer={
                                <TotalsRow
                                    columns={clientColumns}
                                    values={{ client: total, agreements: formatNumber(clientSum('agreements')), units: formatNumber(clientSum('units')), people: formatNumber(clientSum('people')), rentNow: amount(clientSum('rent')) }}
                                />
                            }
                        />
                    ) : (
                        <ReportEmpty>{t('reports.occupancy.emptyClients')}</ReportEmpty>
                    )}
                </ReportSection>

                {kinds.length > 0 && (
                    <ReportSection title={t('reports.kit.finalCalculation')} description={`${onDay}. ${amountsIn}`} flush>
                        <DataTable columns={kindColumns} rows={kinds} rowKey="kind" footer={<TotalsRow columns={kindColumns} values={{ kind: total, ...occupancyTotals }} />} />
                    </ReportSection>
                )}
            </div>
        </ReportLayout>
    );
}
