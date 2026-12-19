import DataTable, { TotalsRow } from '@/Components/DataTable';
import { CASH_CATEGORIES, transactionHref } from '@/Components/FinanceBadges';
import FacetFilter from '@/Components/FacetFilter';
import ListPagination, { PER_PAGE_OPTIONS } from '@/Components/ListPagination';
import { ListSearch, SortMenu } from '@/Components/ListToolbar';
import PeriodFilter, { usePeriodLabel } from '@/Components/PeriodFilter';
import PropertyFilter from '@/Components/PropertyFilter';
import { ListEmpty } from '@/Components/RecordList';
import ReportLayout, { Amount, useAmountFormat } from '@/Components/ReportLayout';
import StatCard from '@/Components/StatCard';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardFooter } from '@/components/ui/card';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Spinner } from '@/components/ui/spinner';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useCan } from '@/hooks/use-can';
import { useListQuery } from '@/hooks/use-list-query';
import { useTranslation } from '@/hooks/use-translation';
import { downloadCsv } from '@/lib/csv';
import { downloadBlob } from '@/lib/download';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import axios from 'axios';
import { ArrowDownLeftIcon, ArrowUpRightIcon, BanknoteIcon, ChevronDownIcon, CircleAlertIcon, CoinsIcon, DownloadIcon, FileSpreadsheetIcon, FileTextIcon, ScaleIcon, SheetIcon, XIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

const TYPING_DELAY_MS = 500;

// What the report opens on; anything else is kept in the link.
const DEFAULTS = {
    search: '',
    category: [],
    period: '',
    property: '',
    flow: '',
    min: '',
    max: '',
    view: 'payments',
    sort: 'date',
    direction: 'desc',
    perPage: PER_PAGE_OPTIONS[0],
};

// "Clear filters" sets these back, and leaves the view, the order and the page size as they are.
const CLEARED = { period: '', property: '', flow: '', min: '', max: '' };

/** The filters as the link and the download carry them. */
const toParams = (filters) => Object.fromEntries(Object.entries(filters).filter(([key, value]) => (Array.isArray(value) ? value.length > 0 : value !== DEFAULTS[key])));

/** An amount as it is typed, kept to what the server reads: digits and two decimals. */
const cleanAmount = (text) => text.replace(/[^\d.]/g, '').match(/^\d{0,12}(\.\d{0,2})?/)[0];

/**
 * One end of the amounts shown. It applies after a pause in typing, or at
 * once on Enter or when the field is left.
 */
function AmountFilter({ label, currency, value, onChange, isInvalid }) {
    const [text, setText] = useState(value);
    const typed = text.replace(/\.$/, '');
    const apply = () => typed !== value && onChange(typed);

    useEffect(() => setText(value), [value]);

    useEffect(() => {
        if (typed === value) {
            return undefined;
        }

        const timeout = setTimeout(() => onChange(typed), TYPING_DELAY_MS);

        return () => clearTimeout(timeout);
        // Only typing starts the wait again, not a new `onChange` from a render.
    }, [typed, value]);

    return (
        <label className="flex min-w-0 flex-1 flex-col gap-1 sm:w-44 sm:flex-none">
            <span className="text-xs font-semibold text-muted-foreground">{label}</span>
            <InputGroup className={cn('h-9', value !== '' && 'border-brand-cyan/40 bg-brand-cyan/[0.06]')}>
                <InputGroupAddon>{currency}</InputGroupAddon>
                <InputGroupInput
                    value={text}
                    onChange={(event) => setText(cleanAmount(event.target.value))}
                    onBlur={apply}
                    onKeyDown={(event) => event.key === 'Enter' && apply()}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0"
                    aria-invalid={isInvalid || undefined}
                    className="font-medium tabular-nums"
                />
            </InputGroup>
        </label>
    );
}

/**
 * A short row of choices, one at a time.
 */
function Choice({ label, value, options, onChange }) {
    return (
        <ToggleGroup aria-label={label} spacing={0} value={[value]} onValueChange={([next]) => next && onChange(next)} className="gap-0.5 rounded-full bg-card p-0.5 ring-1 ring-slate-200 dark:ring-border">
            {options.map((option) => (
                <ToggleGroupItem
                    key={option.value}
                    value={option.value}
                    className="h-8 rounded-full! px-3.5 text-sm font-semibold text-slate-600 hover:bg-blue-50 hover:text-brand-royal aria-pressed:bg-brand-royal aria-pressed:text-white aria-pressed:hover:bg-brand-royal dark:text-muted-foreground dark:aria-pressed:bg-brand-cyan dark:aria-pressed:text-brand-navy"
                >
                    {option.label}
                </ToggleGroupItem>
            ))}
        </ToggleGroup>
    );
}

/**
 * The report as a PDF, an Excel workbook or a CSV: everything the filters
 * show, not only the page on screen, fetched when it is asked for.
 */
function DownloadMenu({ company, period, filters, properties, kinds, lineCount, paymentCount, limit, onError }) {
    const { t, isRtl, formatDate, formatExactMoney, formatNumber } = useTranslation();
    const { full } = usePeriodLabel();
    const amount = useAmountFormat();
    const [isBusy, setIsBusy] = useState(false);
    const isPeople = filters.view === 'people';
    const title = t('reports.cash.title');
    const name = `cash-payments${isPeople ? '-per-person' : ''}-${period.from ? `${period.from}_${period.to}` : 'all-time'}`;
    const property = properties.find((option) => String(option.id) === filters.property);

    // What the figures cover, as lines at the top of the file.
    const narrowed = [
        `${t('reports.cash.download.property')}: ${property?.name ?? t('reports.cash.download.allProperties')}`,
        filters.flow && t(`reports.cash.filters.${filters.flow}`),
        filters.category.length > 0 && `${t('reports.cash.filters.kind')}: ${kinds.filter((kind) => filters.category.includes(kind.value)).map((kind) => kind.label).join(', ')}`,
        filters.min && `${t('reports.cash.filters.min')}: ${formatExactMoney(Number(filters.min), company.currency)}`,
        filters.max && `${t('reports.cash.filters.max')}: ${formatExactMoney(Number(filters.max), company.currency)}`,
        filters.search && `${t('reports.cash.download.search')}: ${filters.search}`,
    ]
        .filter(Boolean)
        .join(' · ');
    const amountsIn = t('reports.common.amountsIn', { currency: company.currency });

    // Each table's columns, with how wide each is in Excel (`excel`, in characters) and in the PDF (`pdf`, in percent).
    const column = (id, excel, pdf, type) => ({ header: t(`reports.cash.columns.${id}`), type, width: excel, pdf });
    const paymentColumns = [
        column('number', 7, 5, 'count'),
        column('date', 14, 10, 'date'),
        column('party', 34, 22),
        column('receipt', 18, 13),
        column('kind', 22, 14),
        column('property', 34, 18),
        column('received', 16, 9, 'amount'),
        column('paidOut', 16, 9, 'amount'),
        column('detail', 34, 0),
    ];
    const peopleColumns = [column('number', 7, 6, 'count'), column('party', 40, 38), column('payments', 12, 12, 'count'), column('lastDate', 16, 16, 'date'), column('received', 18, 14, 'amount'), column('paidOut', 18, 14, 'amount')];
    const party = (row) => row.party ?? t('reports.cash.unnamed');
    const paymentRow = (row, index) => [
        index + 1,
        row.date,
        party(row),
        row.number,
        t(`finance.category.${row.category}`),
        row.properties.join(', '),
        row.direction === 'in' ? row.amount : null,
        row.direction === 'out' ? row.amount : null,
        row.detail,
    ];
    const personRow = (row, index) => [index + 1, party(row), row.payments, row.lastDate, row.received || null, row.paidOut || null];
    const total = t('reports.common.total');
    const paymentTotals = (totals) => [null, total, null, null, null, null, totals.in.amount, totals.out.amount, null];
    const peopleTotals = (totals) => [null, total, totals.in.count + totals.out.count, null, totals.in.amount, totals.out.amount];

    const preparedLine = (prepared) => t('reports.common.prepared', { date: formatDate(prepared.date), time: prepared.time, name: prepared.by });

    const makeExcel = async (data) => {
        const { makeWorkbook } = await import('@/lib/xlsx');
        const notes = [company.legalName ?? company.name, `${t('reports.cash.download.period')}: ${full(period)}`, narrowed, `${amountsIn} ${preparedLine(data.prepared)}`];
        const payments = { name: t('reports.cash.views.payments'), title, notes, columns: paymentColumns, rows: data.payments.map(paymentRow), totals: paymentTotals(data.totals), isRtl };
        const people = {
            name: t('reports.cash.views.people'),
            title: `${title} · ${t('reports.cash.views.people')}`,
            notes,
            columns: peopleColumns,
            rows: data.people.map(personRow),
            totals: peopleTotals(data.totals),
            isRtl,
        };

        // The table on screen opens first.
        downloadBlob(`${name}.xlsx`, makeWorkbook(isPeople ? [people, payments] : [payments, people]));
    };

    const makePdf = async (data) => {
        const { makeReportPdf } = await import('@/lib/report-pdf');
        const columns = isPeople ? peopleColumns : paymentColumns;
        const shown = columns.map((item, index) => index).filter((index) => columns[index].pdf > 0);
        const print = (values) =>
            shown.map((index) => {
                const value = values[index];

                if (value === null || value === undefined) {
                    return '';
                }

                // A total names itself under whichever column comes first, dates included.
                switch (typeof value === 'number' || value !== total ? columns[index].type : 'text') {
                    case 'amount':
                        return amount(value);
                    case 'count':
                        return formatNumber(value);
                    case 'date':
                        return formatDate(value);
                    default:
                        return value;
                }
            });
        const money = (value) => formatExactMoney(value, company.currency);

        downloadBlob(
            `${name}.pdf`,
            await makeReportPdf({
                title: isPeople ? `${title} · ${t('reports.cash.views.people')}` : title,
                company,
                covers: full(period),
                preparedLine: preparedLine(data.prepared),
                notes: [narrowed, amountsIn],
                figures: [
                    { label: t('reports.cash.stats.received'), value: money(data.totals.in.amount) },
                    { label: t('reports.cash.stats.paidOut'), value: money(data.totals.out.amount) },
                    { label: t('reports.cash.stats.net'), value: money(data.totals.in.amount - data.totals.out.amount) },
                    { label: t('reports.cash.columns.payments'), value: formatNumber(data.totals.in.count + data.totals.out.count) },
                ],
                columns: shown.map((index) => ({ header: columns[index].header, width: columns[index].pdf, align: columns[index].type === 'amount' ? 'end' : undefined })),
                rows: (isPeople ? data.people.map(personRow) : data.payments.map(paymentRow)).map(print),
                totals: print(isPeople ? peopleTotals(data.totals) : paymentTotals(data.totals)),
                pageLabel: (page, pages) => t('reports.cash.download.page', { page, pages }),
                isRtl,
            }),
        );
    };

    const makeCsv = async (data) => {
        const columns = isPeople ? peopleColumns : paymentColumns;

        downloadCsv(
            `${name}.csv`,
            columns.map((item) => item.header),
            isPeople ? data.people.map(personRow) : data.payments.map(paymentRow),
        );
    };

    const download = async (make, lines, mostLines, tooMany) => {
        onError(null);

        if (lines > mostLines) {
            onError(t(tooMany, { limit: mostLines }));

            return;
        }

        setIsBusy(true);

        try {
            const { data } = await axios.get(route('reports.cash.download', toParams(filters)));

            await make(data);
        } catch {
            onError(t('reports.cash.download.failed'));
        } finally {
            setIsBusy(false);
        }
    };

    const tooMany = 'reports.cash.download.tooMany';
    const items = [
        {
            key: 'pdf',
            icon: FileTextIcon,
            onClick: async () => {
                const { MAX_PDF_ROWS } = await import('@/lib/report-pdf');

                return paymentCount > limit ? download(makePdf, paymentCount, limit, tooMany) : download(makePdf, lineCount, MAX_PDF_ROWS, 'reports.cash.download.tooManyPdf');
            },
        },
        { key: 'excel', icon: FileSpreadsheetIcon, onClick: () => download(makeExcel, paymentCount, limit, tooMany) },
        { key: 'csv', icon: SheetIcon, onClick: () => download(makeCsv, paymentCount, limit, tooMany) },
    ];

    return (
        <DropdownMenu>
            <DropdownMenuTrigger render={<Button disabled={isBusy || paymentCount === 0} />}>
                {isBusy ? <Spinner data-icon="inline-start" /> : <DownloadIcon data-icon="inline-start" />}
                {t(isBusy ? 'reports.cash.download.busy' : 'reports.cash.download.button')}
                <ChevronDownIcon data-icon="inline-end" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuGroup>
                    <DropdownMenuLabel>{t('reports.cash.download.label')}</DropdownMenuLabel>
                    {items.map(({ key, icon: Icon, onClick }) => (
                        <DropdownMenuItem key={key} onClick={onClick}>
                            <Icon />
                            <span className="flex flex-col">
                                <span className="font-medium">{t(`reports.cash.download.${key}`)}</span>
                                <span className="text-xs text-muted-foreground">{t(`reports.cash.download.${key}Hint`)}</span>
                            </span>
                        </DropdownMenuItem>
                    ))}
                </DropdownMenuGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/**
 * The cash report: every payment made in cash over a period, or what each
 * person paid and was paid altogether, for every property or one, narrowed
 * by amount, kind and name, to read or to download.
 */
export default function Cash(props) {
    const { t } = useTranslation();

    if (props.company === null) {
        return <ReportLayout title={t('reports.cash.title')} description={t('reports.cash.description')} icon={BanknoteIcon} company={null} />;
    }

    return <CashReport {...props} />;
}

function CashReport({ company, prepared, period, filters, properties, kinds, totals, rows, downloadLimit }) {
    const { t, formatCurrency, formatDate, formatNumber } = useTranslation();
    const can = useCan();
    const amount = useAmountFormat();
    const [downloadError, setDownloadError] = useState(null);
    const { query, search, setSearch, reset, visit, isLoading } = useListQuery({
        routeName: 'reports.cash',
        filters,
        defaults: DEFAULTS,
        facetKeys: ['category'],
        only: ['period', 'kinds', 'totals', 'rows', 'prepared'],
        resetTo: CLEARED,
    });

    const currency = company.currency;
    const isPeople = filters.view === 'people';
    const paymentCount = totals.in.count + totals.out.count;
    const net = totals.in.amount - totals.out.amount;
    const isFiltered = query.search !== '' || query.category.length > 0 || Object.keys(CLEARED).some((key) => query[key] !== '');
    const isInvalidRange = filters.min !== '' && filters.max !== '' && Number(filters.min) > Number(filters.max);
    const kindOptions = kinds.map((kind) => ({ ...kind, label: t(`finance.categories.${kind.value}`), icon: CASH_CATEGORIES[kind.value].icon }));

    const partyCell = (row, clientId) => {
        const name = (
            <span dir="auto" className="block max-w-64 truncate font-medium">
                {row.party ?? <span className="font-normal text-muted-foreground">{t('reports.cash.unnamed')}</span>}
            </span>
        );

        return clientId && can('clients.view') ? (
            <Link href={route('clients.show', clientId)} className="underline-offset-4 hover:text-brand-ink hover:underline">
                {name}
            </Link>
        ) : (
            name
        );
    };
    const moneyColumns = [
        { id: 'received', header: t('reports.cash.columns.received'), align: 'end', cell: (row) => <Amount value={row.received ?? (row.direction === 'in' ? row.amount : 0)} className="font-semibold text-success" /> },
        { id: 'paidOut', header: t('reports.cash.columns.paidOut'), align: 'end', cell: (row) => <Amount value={row.paidOut ?? (row.direction === 'out' ? row.amount : 0)} className="font-semibold text-destructive" /> },
    ];
    const paymentColumns = [
        { id: 'date', header: t('reports.cash.columns.date'), cell: (row) => <span className="whitespace-nowrap tabular-nums">{formatDate(row.date)}</span> },
        { id: 'party', header: t('reports.cash.columns.party'), cell: (row) => partyCell(row, row.category === 'client_payment' ? row.parentId : null) },
        {
            id: 'receipt',
            header: t('reports.cash.columns.receipt'),
            cell: (row) => (
                <div className="flex min-w-0 flex-col">
                    <Link href={transactionHref(row)} className="font-medium whitespace-nowrap text-brand-ink underline-offset-4 hover:underline">
                        {row.number ?? t(`finance.category.${row.category}`)}
                    </Link>
                    {row.detail && (
                        <span dir="auto" className="max-w-48 truncate text-xs text-muted-foreground">
                            {row.detail}
                        </span>
                    )}
                </div>
            ),
        },
        {
            id: 'kind',
            header: t('reports.cash.columns.kind'),
            cell: (row) => {
                const { icon: Icon, color } = CASH_CATEGORIES[row.category];

                return (
                    <span className="flex items-center gap-2 whitespace-nowrap">
                        <Icon className="size-4 shrink-0" style={{ color }} />
                        {t(`finance.category.${row.category}`)}
                    </span>
                );
            },
        },
        {
            id: 'property',
            header: t('reports.cash.columns.property'),
            cell: (row) =>
                row.properties.length > 0 ? (
                    <span title={row.properties.join(', ')} className="flex items-baseline gap-1.5">
                        <span dir="auto" className="max-w-48 truncate">
                            {row.properties[0]}
                        </span>
                        {row.properties.length > 1 && <span className="shrink-0 text-xs text-muted-foreground">{t('reports.cash.moreProperties', { count: row.properties.length - 1 })}</span>}
                    </span>
                ) : (
                    <span className="text-muted-foreground">—</span>
                ),
        },
        ...moneyColumns,
    ];
    const peopleColumns = [
        { id: 'party', header: t('reports.cash.columns.party'), cell: (row) => partyCell(row, row.clientId) },
        { id: 'payments', header: t('reports.cash.columns.payments'), align: 'end', cell: (row) => <span className="tabular-nums">{formatNumber(row.payments)}</span> },
        { id: 'lastDate', header: t('reports.cash.columns.lastDate'), cell: (row) => <span className="whitespace-nowrap tabular-nums">{formatDate(row.lastDate)}</span> },
        ...moneyColumns,
    ];
    const columns = isPeople ? peopleColumns : paymentColumns;

    const toolbar = (
        <Card className="gap-0 py-0 print:hidden">
            <section aria-label={t('reports.cash.filters.label')} className="flex flex-col gap-3 px-4 py-4 sm:px-5 lg:px-6">
                <div className="flex flex-wrap items-center gap-2">
                    <PeriodFilter period={period} onChange={(value) => visit({ period: value })} />
                    <PropertyFilter properties={properties} chosen={query.property} onChange={(value) => visit({ property: value })} />
                    <Choice
                        label={t('reports.cash.filters.flow')}
                        value={query.flow || 'all'}
                        onChange={(flow) => visit({ flow: flow === 'all' ? '' : flow })}
                        options={[
                            { value: 'all', label: t('reports.cash.filters.all') },
                            { value: 'in', label: t('reports.cash.filters.in') },
                            { value: 'out', label: t('reports.cash.filters.out') },
                        ]}
                    />
                    <FacetFilter title={t('reports.cash.filters.kind')} options={kindOptions} selected={query.category} onChange={(category) => visit({ category })} />
                </div>
                <div className="flex flex-wrap items-end gap-2">
                    <AmountFilter label={t('reports.cash.filters.min')} currency={currency} value={query.min} onChange={(min) => visit({ min })} isInvalid={isInvalidRange} />
                    <AmountFilter label={t('reports.cash.filters.max')} currency={currency} value={query.max} onChange={(max) => visit({ max })} isInvalid={isInvalidRange} />
                    <ListSearch
                        id="reports-cash-search"
                        value={search}
                        onChange={setSearch}
                        placeholder={t('reports.cash.filters.searchPlaceholder')}
                        label={t('reports.cash.filters.searchLabel')}
                        isLoading={isLoading}
                        className="w-full sm:w-80"
                    />
                    {isFiltered && (
                        <Button variant="ghost" onClick={reset}>
                            <XIcon data-icon="inline-start" />
                            {t('reports.cash.filters.clear')}
                        </Button>
                    )}
                </div>
                {isInvalidRange && <p className="text-sm text-destructive">{t('reports.cash.filters.invalidRange')}</p>}
                {filters.property !== '' && <p className="text-sm text-muted-foreground">{t('reports.cash.propertyNote')}</p>}
            </section>
        </Card>
    );

    return (
        <ReportLayout
            title={t('reports.cash.title')}
            description={t('reports.cash.description')}
            icon={BanknoteIcon}
            company={company}
            prepared={prepared}
            period={period}
            toolbar={toolbar}
            actions={
                <DownloadMenu
                    company={company}
                    period={period}
                    filters={filters}
                    properties={properties}
                    kinds={kindOptions}
                    lineCount={rows.total}
                    paymentCount={paymentCount}
                    limit={downloadLimit}
                    onError={setDownloadError}
                />
            }
        >
            {downloadError && (
                <Alert variant="destructive" className="print:hidden">
                    <CircleAlertIcon />
                    <AlertTitle>{downloadError}</AlertTitle>
                </Alert>
            )}

            <section aria-label={t('reports.cash.stats.label')} className={cn('grid grid-cols-2 gap-3 transition-opacity sm:gap-4 xl:grid-cols-4 print:grid-cols-4', isLoading && 'opacity-60')}>
                <StatCard icon={ArrowDownLeftIcon} tone="success" label={t('reports.cash.stats.received')} value={formatCurrency(totals.in.amount, currency)} detail={t('reports.common.payments', { count: totals.in.count })} />
                <StatCard icon={ArrowUpRightIcon} tone="gold" label={t('reports.cash.stats.paidOut')} value={formatCurrency(totals.out.amount, currency)} detail={t('reports.common.payments', { count: totals.out.count })} />
                <StatCard
                    icon={ScaleIcon}
                    tone={net < 0 ? 'warning' : 'primary'}
                    label={t('reports.cash.stats.net')}
                    value={formatCurrency(net, currency)}
                    detail={t(net < 0 ? 'reports.cash.stats.netShort' : 'reports.cash.stats.netDetail')}
                />
                <StatCard
                    icon={CoinsIcon}
                    tone="violet"
                    label={t('reports.cash.stats.average')}
                    value={formatCurrency(paymentCount > 0 ? (totals.in.amount + totals.out.amount) / paymentCount : 0, currency)}
                    detail={t('reports.common.payments', { count: paymentCount })}
                />
            </section>

            <Card className="gap-0 py-0">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-5 lg:px-6 print:hidden">
                    <Choice
                        label={t('reports.cash.views.label')}
                        value={query.view}
                        onChange={(view) => visit({ view })}
                        options={[
                            { value: 'payments', label: t('reports.cash.views.payments') },
                            { value: 'people', label: t('reports.cash.views.people') },
                        ]}
                    />
                    <SortMenu
                        options={['date', 'amount'].map((value) => ({ value, label: t(`reports.cash.filters.sort.${value}`) }))}
                        sort={query.sort}
                        direction={query.direction}
                        onSortChange={(sort, direction) => visit({ sort, direction })}
                    />
                </div>
                <div aria-busy={isLoading} className={cn('transition-opacity', isLoading && 'opacity-60')}>
                    {rows.data.length > 0 ? (
                        <DataTable
                            columns={columns}
                            rows={rows.data}
                            rowKey="key"
                            footer={
                                <TotalsRow
                                    columns={columns}
                                    values={{
                                        [columns[0].id]: t(rows.last_page > 1 ? 'reports.cash.totalAllPages' : 'reports.common.total'),
                                        ...(isPeople ? { payments: formatNumber(paymentCount) } : {}),
                                        received: amount(totals.in.amount),
                                        paidOut: amount(totals.out.amount),
                                    }}
                                />
                            }
                        />
                    ) : (
                        <ListEmpty icon={BanknoteIcon} title={t('reports.cash.empty.title')} description={t('reports.cash.empty.description')} />
                    )}
                </div>
                {rows.total > 0 && (
                    <CardFooter className="bg-transparent px-4 py-3 sm:px-5 lg:px-6 print:hidden">
                        <ListPagination paginator={rows} perPage={query.perPage} onPageChange={(page) => visit({}, page)} onPerPageChange={(perPage) => visit({ perPage })} />
                    </CardFooter>
                )}
            </Card>
        </ReportLayout>
    );
}
