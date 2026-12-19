import ChangeBadge from '@/Components/ChangeBadge';
import DataTable, { TotalsRow } from '@/Components/DataTable';
import FacetFilter from '@/Components/FacetFilter';
import { CASH_CATEGORIES, METHOD_ICONS, transactionHref } from '@/Components/FinanceBadges';
import ListPagination from '@/Components/ListPagination';
import { ListSearch, SortMenu } from '@/Components/ListToolbar';
import PeriodFilter, { usePeriodLabel } from '@/Components/PeriodFilter';
import PropertyFilter from '@/Components/PropertyFilter';
import ReportLayout, { Amount, ReportEmpty, ReportSection, useAmountFormat } from '@/Components/ReportLayout';
import { useCalendarFormat } from '@/Components/StaffBadges';
import StatCard from '@/Components/StatCard';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Spinner } from '@/components/ui/spinner';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useListQuery } from '@/hooks/use-list-query';
import { useTranslation } from '@/hooks/use-translation';
import { downloadCsv } from '@/lib/csv';
import { downloadBlob } from '@/lib/download';
import { MAX_PDF_ROWS, makeReportPdf } from '@/lib/report-pdf';
import { cn } from '@/lib/utils';
import { makeWorkbook } from '@/lib/xlsx';
import { Link } from '@inertiajs/react';
import axios from 'axios';
import {
    ArrowDownLeftIcon,
    ArrowUpRightIcon,
    ChevronDownIcon,
    CircleAlertIcon,
    CircleHelpIcon,
    ClockIcon,
    DownloadIcon,
    FileSpreadsheetIcon,
    FileTextIcon,
    HandCoinsIcon,
    ReceiptTextIcon,
    RotateCcwIcon,
    ScaleIcon,
    SlidersHorizontalIcon,
} from 'lucide-react';
import { useState } from 'react';
import { AmountRange, DateRange, FilterGroup } from './Partials/ReportKit';

const PAGE_SIZES = [25, 50, 100];
const NO_FILTERS = { period: '', property: '', direction: '', min: '', max: '' };
const DEFAULTS = { search: '', category: [], method: [], sort: 'date', order: 'desc', perPage: PAGE_SIZES[0], ...NO_FILTERS };
const FACETS = ['category', 'method'];
const RELOADED = ['prepared', 'period', 'previousPeriod', 'facets', 'totals', 'previousTotals', 'months', 'methods', 'transactions'];

/**
 * Every filter of the report in one card: the dates, property, amounts,
 * kind and search in an even grid, then how it was paid and which way it
 * went as buttons. They work together, and all of the report follows them.
 */
function Filters({ list, period, properties, facets }) {
    const { t, formatNumber } = useTranslation();
    const { query, search, setSearch, reset, visit, isLoading } = list;
    const isFiltered = search !== '' || FACETS.some((key) => query[key].length > 0) || Object.keys(NO_FILTERS).some((key) => query[key] !== '');
    const methods = facets.method.filter((option) => option.value !== 'deposit' || option.count > 0 || query.method.includes('deposit'));
    const kinds = query.category;
    const kindLabel = kinds.length === 0 ? t('reports.payments.filters.anyKind') : kinds.length === 1 ? t(`finance.categories.${kinds[0]}`) : t('reports.payments.filters.kind');

    return (
        <Card className="gap-0 py-0 print:hidden">
            <div className="flex min-h-14 items-center justify-between gap-3 border-b px-4 py-2 sm:px-5 lg:px-6">
                <h2 className="flex items-center gap-2 font-heading text-base font-bold">
                    <SlidersHorizontalIcon className="size-4 text-brand-royal dark:text-brand-cyan" />
                    {t('reports.payments.filters.title')}
                </h2>
                <Button variant="ghost" size="sm" disabled={!isFiltered} onClick={reset}>
                    <RotateCcwIcon data-icon="inline-start" />
                    {t('properties.filters.clearAll')}
                </Button>
            </div>

            <div className="grid items-start gap-x-6 gap-y-5 px-4 py-5 sm:px-5 md:grid-cols-2 lg:px-6 2xl:grid-cols-3">
                <FilterGroup label={t('finance.period.label')}>
                    <PeriodFilter
                        period={period}
                        onChange={(value) => visit({ period: value })}
                        className="w-full [&>[aria-haspopup]]:min-w-0 [&>[aria-haspopup]]:flex-1 [&>[aria-haspopup]]:justify-start [&>[aria-haspopup]]:overflow-hidden [&>[aria-haspopup]]:rounded-xl [&>[aria-haspopup]]:px-3 [&>[aria-haspopup]>svg:last-child]:ms-auto"
                    />
                </FilterGroup>
                <DateRange period={period} onChange={(value) => visit({ period: value })} />
                <FilterGroup label={t('finance.overview.property.label')} className="[&_[data-slot=input-group]]:w-full">
                    <PropertyFilter properties={properties} chosen={query.property} onChange={(value) => visit({ property: value })} />
                </FilterGroup>
                <AmountRange min={query.min} max={query.max} onChange={visit} />
                <FilterGroup label={t('reports.payments.filters.kind')} className="[&>button]:h-10 [&>button]:justify-start [&>button]:overflow-hidden [&>button]:rounded-xl [&>button]:px-3">
                    <FacetFilter
                        title={kindLabel}
                        options={facets.category.map((option) => ({ ...option, label: t(`finance.categories.${option.value}`), icon: CASH_CATEGORIES[option.value].icon }))}
                        selected={kinds}
                        onChange={(category) => visit({ category })}
                    />
                </FilterGroup>
                <FilterGroup label={t('reports.payments.filters.search')}>
                    <ListSearch
                        id="payments-report-search"
                        value={search}
                        onChange={setSearch}
                        placeholder={t('reports.payments.filters.searchPlaceholder')}
                        label={t('reports.payments.filters.search')}
                        isLoading={isLoading}
                        className="h-10 w-full rounded-xl"
                    />
                </FilterGroup>
            </div>

            <div className="flex flex-wrap items-start gap-x-10 gap-y-5 border-t px-4 py-5 sm:px-5 lg:px-6">
                <FilterGroup label={t('reports.payments.filters.method')}>
                    <div className="flex flex-wrap gap-2">
                        {methods.map(({ value, count }) => {
                            const Icon = METHOD_ICONS[value];
                            const isChosen = query.method.includes(value);

                            return (
                                <Button
                                    key={value}
                                    variant={isChosen ? 'default' : 'outline'}
                                    aria-pressed={isChosen}
                                    onClick={() => visit({ method: isChosen ? query.method.filter((method) => method !== value) : [...query.method, value] })}
                                >
                                    <Icon data-icon="inline-start" />
                                    {t(`leasing.methods.${value}`)}
                                    <span className={cn('text-xs tabular-nums', isChosen ? 'opacity-80' : 'text-muted-foreground')}>{formatNumber(count)}</span>
                                </Button>
                            );
                        })}
                    </div>
                </FilterGroup>
                <FilterGroup label={t('reports.payments.filters.direction')}>
                    <ToggleGroup
                        variant="outline"
                        spacing={0}
                        value={[query.direction || 'all']}
                        onValueChange={([value]) => value && visit({ direction: value === 'all' ? '' : value })}
                        aria-label={t('reports.payments.filters.direction')}
                    >
                        {['all', 'in', 'out'].map((value) => (
                            <ToggleGroupItem key={value} value={value} className="h-10 px-4!">
                                {value === 'all' ? t('reports.payments.filters.all') : t(`finance.directions.${value}`)}
                            </ToggleGroupItem>
                        ))}
                    </ToggleGroup>
                </FilterGroup>
            </div>
        </Card>
    );
}

/**
 * Every payment the filters show, as a PDF, an Excel workbook (with
 * the calculation and the totals by month on sheets of their own) or a CSV, whatever page is on screen.
 */
function DownloadMenu({ total, limit, onDownload }) {
    const { t, formatNumber } = useTranslation();
    const [isBusy, setIsBusy] = useState(false);
    const [error, setError] = useState(null);

    const download = async (format) => {
        const most = format === 'pdf' ? MAX_PDF_ROWS : limit;

        if (total > most) {
            setError(t(format === 'pdf' ? 'reports.payments.download.tooManyPdf' : 'reports.payments.download.tooMany', { limit: formatNumber(most) }));

            return;
        }

        setError(null);
        setIsBusy(true);

        try {
            await onDownload(format);
        } catch {
            setError(t('reports.payments.download.failed'));
        } finally {
            setIsBusy(false);
        }
    };

    return (
        <div className="flex flex-col items-end gap-2">
            <DropdownMenu>
                <DropdownMenuTrigger render={<Button disabled={isBusy || total === 0} />}>
                    {isBusy ? <Spinner data-icon="inline-start" /> : <DownloadIcon data-icon="inline-start" />}
                    {t(isBusy ? 'reports.payments.download.busy' : 'reports.payments.download.button')}
                    <ChevronDownIcon data-icon="inline-end" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                    <DropdownMenuGroup>
                        <DropdownMenuLabel>{t('reports.payments.download.label')}</DropdownMenuLabel>
                        {[
                            ['pdf', FileTextIcon],
                            ['excel', FileSpreadsheetIcon],
                            ['csv', FileSpreadsheetIcon],
                        ].map(([format, Icon]) => (
                            <DropdownMenuItem key={format} onClick={() => download(format)}>
                                <Icon />
                                {t(`reports.payments.download.${format}`)}
                            </DropdownMenuItem>
                        ))}
                    </DropdownMenuGroup>
                </DropdownMenuContent>
            </DropdownMenu>
            {error && (
                <Alert variant="destructive" className="max-w-sm">
                    <CircleAlertIcon />
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            )}
        </div>
    );
}

/**
 * The payments report: every payment in and out that matches the filters,
 * under what they come to altogether, ending with the calculation by how
 * they were paid.
 */
export default function Payments({ company, ...props }) {
    const { t } = useTranslation();

    if (company === null) {
        return <ReportLayout title={t('reports.payments.title')} description={t('reports.payments.description')} icon={HandCoinsIcon} company={null} />;
    }

    return <Report company={company} {...props} />;
}

function Report({ company, prepared, period, previousPeriod, filters, properties, facets, totals, previousTotals, months, methods, transactions, downloadLimit }) {
    const { t, formatCurrency, formatDate, formatNumber, isRtl } = useTranslation();
    const { full, range } = usePeriodLabel();
    const { formatMonth } = useCalendarFormat();
    const amount = useAmountFormat();
    const list = useListQuery({ routeName: 'reports.payments', filters, defaults: DEFAULTS, facetKeys: FACETS, only: RELOADED, resetTo: NO_FILTERS });
    const { query, visit, reset, isLoading } = list;

    const title = t('reports.payments.title');
    const currency = company.currency;
    const net = totals.in.amount - totals.out.amount;
    const previousLabel = previousPeriod ? range(previousPeriod) : null;
    const chosenProperty = properties.find((property) => String(property.id) === filters.property);
    const propertyName = chosenProperty?.name ?? t('finance.overview.property.all');
    const preparedLine = t('reports.common.prepared', { date: formatDate(prepared.date), time: prepared.time, name: prepared.by });
    const methodName = (method) => (method ? t(`leasing.methods.${method}`) : t('reports.payments.noMethod'));
    const amountsIn = t('reports.common.amountsIn', { currency });

    // What the report is narrowed to, in words, for paper and the downloads.
    const applied = [
        [t('finance.overview.property.label'), propertyName],
        filters.method.length > 0 && [t('reports.payments.filters.method'), filters.method.map(methodName).join(', ')],
        filters.direction && [t('reports.payments.filters.direction'), t(`finance.directions.${filters.direction}`)],
        filters.category.length > 0 && [t('reports.payments.filters.kind'), filters.category.map((kind) => t(`finance.categories.${kind}`)).join(', ')],
        filters.min && [t('reports.payments.filters.min'), amount(Number(filters.min))],
        filters.max && [t('reports.payments.filters.max'), amount(Number(filters.max))],
        filters.search && [t('reports.payments.filters.search'), filters.search],
    ]
        .filter(Boolean)
        .map(([label, value]) => `${label}: ${value}`)
        .join(' · ');

    const text = (id, header, value) => ({ id, header, cell: value });
    const money = (id, value, className) => ({
        id,
        header: t(`reports.payments.columns.${id}`),
        align: 'end',
        cell: (row) => <Amount value={value(row)} className={typeof className === 'function' ? className(row) : className} />,
    });
    const netClass = (value) => cn('font-semibold', value < 0 && 'text-destructive');

    const paymentColumns = [
        text('date', t('reports.payments.columns.date'), (row) => <span className="whitespace-nowrap tabular-nums">{formatDate(row.date)}</span>),
        text('number', t('reports.payments.columns.number'), (row) => {
            const { icon: Icon, color } = CASH_CATEGORIES[row.category];

            return (
                <div className="flex min-w-0 items-center gap-3">
                    <span className="hidden size-9 shrink-0 items-center justify-center rounded-lg 2xl:flex print:hidden" style={{ backgroundColor: `color-mix(in oklab, ${color} 14%, transparent)`, color }}>
                        <Icon className="size-4" />
                    </span>
                    <div className="flex min-w-0 flex-col">
                        <Link href={transactionHref(row)} className="max-w-52 truncate font-medium underline-offset-4 hover:text-brand-ink hover:underline">
                            {row.number ?? t(`finance.category.${row.category}`)}
                        </Link>
                        <span className="text-xs text-muted-foreground">{t(`finance.category.${row.category}`)}</span>
                    </div>
                </div>
            );
        }),
        text('party', t('reports.payments.columns.party'), (row) => (
            <div className="flex min-w-0 flex-col">
                <span dir="auto" className="max-w-36 truncate 2xl:max-w-56">
                    {row.party ?? '—'}
                </span>
                {row.detail && (
                    <span dir="auto" className="max-w-36 truncate 2xl:max-w-56 text-xs text-muted-foreground">
                        {row.detail}
                    </span>
                )}
            </div>
        )),
        text('property', t('reports.common.columns.property'), (row) => (
            <span dir="auto" title={row.properties.join(', ')} className="block max-w-32 truncate 2xl:max-w-48">
                {row.properties.join(', ') || '—'}
            </span>
        )),
        text('method', t('reports.payments.columns.method'), (row) => <MethodName method={row.method} name={methodName(row.method)} />),
        money('in', (row) => (row.direction === 'in' ? row.amount : 0), 'font-semibold text-success'),
        money('out', (row) => (row.direction === 'out' ? row.amount : 0), 'font-semibold'),
    ];

    const inOutLeft = [
        money('in', (row) => row.in),
        money('out', (row) => row.out),
        money(
            'net',
            (row) => row.in - row.out,
            (row) => netClass(row.in - row.out),
        ),
    ];
    const monthColumns = [text('month', t('reports.common.columns.month'), (row) => <span className="font-medium whitespace-nowrap">{formatMonth(row.month)}</span>), ...inOutLeft];
    const methodColumns = [
        text('method', t('reports.payments.columns.method'), (row) => <MethodName method={row.method} name={methodName(row.method)} />),
        { id: 'count', header: t('reports.payments.columns.count'), align: 'end', cell: (row) => <span className="tabular-nums">{formatNumber(row.count)}</span> },
        ...inOutLeft,
    ];

    const total = t('reports.common.total');
    const moneyTotals = { in: amount(totals.in.amount), out: amount(totals.out.amount), net: <span className={netClass(net)}>{amount(net)}</span> };

    const download = async (format) => {
        const { data } = await axios.get(route('reports.payments.download'), { params: route().params });
        const name = `payments-${period.from ? `${period.from}_${period.to}` : 'all-time'}`;
        const headers = [
            t('reports.payments.columns.date'),
            t('reports.payments.columns.number'),
            t('reports.payments.columns.kind'),
            t('reports.payments.columns.party'),
            t('reports.payments.columns.detail'),
            t('reports.common.columns.property'),
            t('reports.payments.columns.method'),
            t('reports.payments.columns.in'),
            t('reports.payments.columns.out'),
        ];
        const cells = (row) => [row.date, row.number, t(`finance.category.${row.category}`), row.party, row.detail, row.properties.join(', '), methodName(row.method), row.direction === 'in' ? row.amount : null, row.direction === 'out' ? row.amount : null];

        if (format === 'csv') {
            downloadCsv(`${name}.csv`, headers, data.payments.map(cells));

            return;
        }

        const covers = full(period);

        if (format === 'pdf') {
            const widths = [8, 11, 11, 18, 9, 14, 9, 10, 10];
            const shown = (value) => (value === null ? '' : amount(value));
            const blob = await makeReportPdf({
                title,
                company,
                covers,
                preparedLine,
                notes: [applied, amountsIn],
                figures: [
                    { label: t('finance.directions.in'), value: formatCurrency(totals.in.amount, currency) },
                    { label: t('finance.directions.out'), value: formatCurrency(totals.out.amount, currency) },
                    { label: t('reports.payments.stats.net'), value: formatCurrency(net, currency) },
                    { label: t('reports.payments.stats.count'), value: formatNumber(totals.count) },
                ],
                columns: headers.map((header, index) => ({ header, width: widths[index], align: index > 6 ? 'end' : undefined })),
                // The calculation closes the table, so its total is the table's own.
                rows: [
                    ...data.payments.map((row) => {
                        const [date, ...rest] = cells(row);

                        return [formatDate(date), ...rest.slice(0, 6), shown(rest[6]), shown(rest[7])];
                    }),
                    Array(9).fill(''),
                    ['', '', '', t('reports.payments.sections.calculation'), '', '', '', '', ''],
                    ...methods.map((row) => ['', '', '', methodName(row.method), '', '', '', amount(row.in), amount(row.out)]),
                ],
                totals: [total, '', '', '', '', '', '', amount(totals.in.amount), amount(totals.out.amount)],
                pageLabel: (page, pages) => t('reports.payments.download.page', { page, pages }),
                isRtl,
            });

            downloadBlob(`${name}.pdf`, blob);

            return;
        }

        const notes = [covers, applied, amountsIn, preparedLine];
        const summary = (key, header, rows) => ({
            name: t(`reports.payments.sections.${key}`),
            title: t(`reports.payments.sections.${key}`),
            notes,
            isRtl,
            columns: [{ header }, ...['in', 'out', 'net'].map((id) => ({ header: t(`reports.payments.columns.${id}`), type: 'amount' }))],
            rows: rows.map(([label, moneyIn, moneyOut]) => [label, moneyIn, moneyOut, moneyIn - moneyOut]),
            totals: [total, totals.in.amount, totals.out.amount, net],
        });

        downloadBlob(
            `${name}.xlsx`,
            makeWorkbook([
                {
                    name: t('reports.payments.sections.payments'),
                    title,
                    notes,
                    isRtl,
                    columns: headers.map((header, index) => ({ header, type: index === 0 ? 'date' : index > 6 ? 'amount' : 'text' })),
                    rows: data.payments.map(cells),
                    totals: [total, null, null, null, null, null, null, totals.in.amount, totals.out.amount],
                },
                summary('months', t('reports.common.columns.month'), months.map((row) => [formatMonth(row.month), row.in, row.out])),
                summary('calculation', t('reports.payments.columns.method'), methods.map((row) => [methodName(row.method), row.in, row.out])),
            ]),
        );
    };

    return (
        <ReportLayout
            title={title}
            description={t('reports.payments.description')}
            icon={HandCoinsIcon}
            routeName="reports.payments"
            company={company}
            prepared={prepared}
            period={period}
            actions={<DownloadMenu total={transactions.total} limit={downloadLimit} onDownload={download} />}
            toolbar={<Filters list={list} period={period} properties={properties} facets={facets} />}
        >
            <p className="hidden text-sm print:block">{applied}</p>

            <div aria-busy={isLoading} className={cn('flex flex-col gap-6 transition-opacity lg:gap-8', isLoading && 'opacity-60')}>
                {totals.count > 0 && (
                    <section aria-labelledby="payments-summary" className="flex flex-col gap-4">
                        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
                            <div className="flex flex-col gap-0.5">
                                <h2 id="payments-summary" className="font-heading text-lg font-bold">
                                    {t('reports.payments.sections.totals')}
                                </h2>
                                <p className="text-sm text-muted-foreground">{[full(period), previousLabel && t('reports.common.comparedWith', { period: previousLabel })].filter(Boolean).join(' · ')}</p>
                            </div>
                            <span className="flex items-center gap-1.5 text-xs text-muted-foreground print:hidden">
                                <ClockIcon className="size-3.5" />
                                {preparedLine}
                            </span>
                        </div>
                        <div className="grid gap-3 min-[430px]:grid-cols-2 sm:gap-4 xl:grid-cols-4 print:grid-cols-4">
                            <StatCard
                                icon={ArrowDownLeftIcon}
                                tone="success"
                                label={t('finance.directions.in')}
                                value={formatCurrency(totals.in.amount, currency)}
                                detail={t('reports.common.payments', { count: totals.in.count })}
                                badge={<ChangeBadge current={totals.in.amount} previous={previousTotals?.in.amount} previousLabel={previousLabel} />}
                            />
                            <StatCard
                                icon={ArrowUpRightIcon}
                                tone="gold"
                                label={t('finance.directions.out')}
                                value={formatCurrency(totals.out.amount, currency)}
                                detail={t('reports.common.payments', { count: totals.out.count })}
                                badge={<ChangeBadge current={totals.out.amount} previous={previousTotals?.out.amount} isGoodWhenUp={false} previousLabel={previousLabel} />}
                            />
                            <StatCard
                                icon={ScaleIcon}
                                tone={net < 0 ? 'warning' : 'primary'}
                                label={t('reports.payments.stats.net')}
                                value={formatCurrency(net, currency)}
                                detail={t(net < 0 ? 'reports.payments.stats.short' : 'reports.payments.stats.left')}
                            />
                            <StatCard
                                icon={ReceiptTextIcon}
                                tone="violet"
                                label={t('reports.payments.stats.count')}
                                value={formatNumber(totals.count)}
                                detail={t('reports.payments.stats.countDetail', { average: formatCurrency(totals.average, currency), largest: formatCurrency(totals.largest, currency) })}
                            />
                        </div>
                    </section>
                )}

                <ReportSection
                    title={t('reports.payments.sections.payments')}
                    description={chosenProperty ? `${amountsIn} ${t('reports.payments.propertyNote')}` : amountsIn}
                    flush={totals.count > 0}
                    action={
                        <SortMenu
                            options={['date', 'amount'].map((value) => ({ value, label: t(`reports.payments.columns.${value}`) }))}
                            sort={query.sort}
                            direction={query.order}
                            onSortChange={(sort, order) => visit({ sort, order })}
                        />
                    }
                >
                    {totals.count > 0 ? (
                        <>
                            <DataTable
                                columns={paymentColumns}
                                rows={transactions.data}
                                rowKey="key"
                                footer={<TotalsRow columns={paymentColumns} values={{ date: total, number: t('reports.common.payments', { count: totals.count }), in: moneyTotals.in, out: moneyTotals.out }} />}
                            />
                            <div className="px-4 pt-4 sm:px-5 lg:px-6 print:[&_button]:hidden">
                                <ListPagination
                                    paginator={transactions}
                                    perPage={query.perPage}
                                    options={PAGE_SIZES}
                                    onPageChange={(page) => visit({}, page)}
                                    onPerPageChange={(perPage) => visit({ perPage })}
                                />
                            </div>
                        </>
                    ) : (
                        <div className="flex flex-col items-center gap-4">
                            <div className="w-full">
                                <ReportEmpty>{t('reports.payments.empty')}</ReportEmpty>
                            </div>
                            <Button variant="outline" onClick={reset}>
                                {t('properties.filters.clearAll')}
                            </Button>
                        </div>
                    )}
                </ReportSection>


                {months.length > 1 && (
                    <ReportSection title={t('reports.payments.sections.months')} description={amountsIn} flush>
                        <DataTable columns={monthColumns} rows={months} rowKey="month" footer={<TotalsRow columns={monthColumns} values={{ month: total, ...moneyTotals }} />} />
                    </ReportSection>
                )}

                {totals.count > 0 && (
                    <ReportSection title={t('reports.payments.sections.calculation')} description={`${t('reports.payments.calculationNote')} ${amountsIn}`} flush>
                        <DataTable
                            columns={methodColumns}
                            rows={methods.map((row) => ({ ...row, key: row.method ?? 'none' }))}
                            rowKey="key"
                            footer={<TotalsRow columns={methodColumns} values={{ method: total, count: formatNumber(totals.count), ...moneyTotals }} />}
                        />
                    </ReportSection>
                )}
            </div>
        </ReportLayout>
    );
}

function MethodName({ method, name }) {
    const Icon = METHOD_ICONS[method] ?? CircleHelpIcon;

    return (
        <span className="flex items-center gap-2 whitespace-nowrap">
            <Icon className="size-4 text-muted-foreground" />
            {name}
        </span>
    );
}
