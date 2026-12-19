import PeriodFilter from '@/Components/PeriodFilter';
import PropertyFilter from '@/Components/PropertyFilter';
import { ListSearch } from '@/Components/ListToolbar';
import { useAmountFormat } from '@/Components/ReportLayout';
import StatCard from '@/Components/StatCard';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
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
import { useTranslation } from '@/hooks/use-translation';
import { downloadCsv } from '@/lib/csv';
import { downloadBlob } from '@/lib/download';
import { MAX_PDF_ROWS, makeReportPdf } from '@/lib/report-pdf';
import { makeWorkbook } from '@/lib/xlsx';
import axios from 'axios';
import { CalendarClockIcon, ChevronDownIcon, CircleAlertIcon, CoinsIcon, DownloadIcon, FileSignatureIcon, FileSpreadsheetIcon, FileTextIcon, KeyRoundIcon, RotateCcwIcon } from 'lucide-react';
import { useState } from 'react';

/**
 * What the four rent reports share: rent as it was paid or spread over its
 * months (`report`: collection or standard), from tenants or to landlords
 * (`flow`: in or out).
 */

export const PAGE_SIZES = [25, 50, 100];
export const NO_FILTERS = { period: '', property: '', kind: '' };
export const DEFAULTS = { search: '', perPage: PAGE_SIZES[0], ...NO_FILTERS };

const KINDS = {
    contract: { icon: FileSignatureIcon, tone: 'primary', routeName: 'contracts.show' },
    short_term: { icon: CalendarClockIcon, tone: 'violet', routeName: 'rentals.show' },
    head_lease: { icon: KeyRoundIcon, tone: 'gold', routeName: 'head-leases.show' },
};

export const agreementHref = (row) => route(KINDS[row.kind].routeName, row.agreementId);

export function KindBadge({ kind }) {
    const { t } = useTranslation();
    const { icon: Icon } = KINDS[kind];

    return (
        <Badge variant="outline" className="whitespace-nowrap">
            <Icon data-icon="inline-start" />
            {t(`reports.rent.kinds.${kind}`)}
        </Badge>
    );
}

function FilterGroup({ label, className, children }) {
    return (
        <div role="group" aria-label={label} className={`flex min-w-0 flex-col gap-2 ${className ?? ''}`}>
            <span className="text-sm leading-snug font-semibold text-slate-800 dark:text-foreground">{label}</span>
            {children}
        </div>
    );
}

/**
 * The reports' filters in one card: the period, property, kind of tenant
 * (for rent coming in) and name. `periodProps` go to the period filter.
 */
export function RentFilters({ list, flow, period, properties, periodProps }) {
    const { t } = useTranslation();
    const { query, search, setSearch, reset, visit, isLoading } = list;
    const isFiltered = search !== '' || Object.keys(NO_FILTERS).some((key) => query[key] !== '');

    return (
        <Card className="flex-row flex-wrap items-end gap-x-4 gap-y-5 px-4 py-5 sm:px-5 lg:px-6 print:hidden">
            <FilterGroup label={t('finance.period.label')}>
                <PeriodFilter period={period} onChange={(value) => visit({ period: value })} {...periodProps} />
            </FilterGroup>
            <FilterGroup label={t('finance.overview.property.label')} className="w-full sm:w-auto sm:[&_[data-slot=input-group]]:w-56">
                <PropertyFilter properties={properties} chosen={query.property} onChange={(value) => visit({ property: value })} />
            </FilterGroup>
            {flow === 'in' && (
                <FilterGroup label={t('reports.rent.filters.kind')}>
                    <ToggleGroup
                        variant="outline"
                        spacing={0}
                        value={[query.kind || 'all']}
                        onValueChange={([value]) => value && visit({ kind: value === 'all' ? '' : value })}
                        aria-label={t('reports.rent.filters.kind')}
                    >
                        {['all', 'contract', 'short_term'].map((value) => (
                            <ToggleGroupItem key={value} value={value} className="h-10 px-4!">
                                {value === 'all' ? t('reports.rent.filters.all') : t(`reports.rent.kinds.${value}`)}
                            </ToggleGroupItem>
                        ))}
                    </ToggleGroup>
                </FilterGroup>
            )}
            <FilterGroup label={t('reports.rent.filters.search')} className="w-full sm:w-auto">
                <ListSearch
                    id="rent-report-search"
                    value={search}
                    onChange={setSearch}
                    placeholder={t('reports.rent.filters.searchPlaceholder')}
                    label={t('reports.rent.filters.search')}
                    isLoading={isLoading}
                    className="h-10 w-full rounded-xl sm:w-52"
                />
            </FilterGroup>
            <Button variant="ghost" disabled={!isFiltered} onClick={reset} className="ms-auto">
                <RotateCcwIcon data-icon="inline-start" />
                {t('properties.filters.clearAll')}
            </Button>
        </Card>
    );
}

/**
 * The rent altogether, beside each kind of tenant's when there are two.
 * `count` says in words how many payments or agreements a figure is of.
 */
export function RentTotals({ totals, label, currency, count }) {
    const { t, formatCurrency } = useTranslation();

    return (
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3 print:grid-cols-3">
            <StatCard icon={CoinsIcon} tone="success" label={label} value={formatCurrency(totals.amount, currency)} detail={count(totals.count)} />
            {totals.kinds.length > 1 &&
                totals.kinds.map((row) => (
                    <StatCard key={row.kind} icon={KINDS[row.kind].icon} tone={KINDS[row.kind].tone} label={t(`reports.rent.kinds.${row.kind}`)} value={formatCurrency(row.amount, currency)} detail={count(row.count)} />
                ))}
        </div>
    );
}

/** What the report is narrowed to, in words, for paper and the downloads. */
export function useAppliedFilters({ filters, properties }) {
    const { t } = useTranslation();
    const property = properties.find((option) => String(option.id) === filters.property);

    return [
        [t('finance.overview.property.label'), property?.name ?? t('finance.overview.property.all')],
        filters.kind && [t('reports.rent.filters.kind'), t(`reports.rent.kinds.${filters.kind}`)],
        filters.search && [t('reports.rent.filters.search'), filters.search],
    ]
        .filter(Boolean)
        .map(([label, value]) => `${label}: ${value}`)
        .join(' · ');
}

/**
 * Every line the filters show as a PDF, an Excel workbook or a CSV,
 * whatever page is on screen. `columns` are `{ header, width, value: (row) => value,
 * type? }`, with `type` date or amount; the last is the one added up.
 * `sheets` are more sheets for the workbook.
 */
export function DownloadMenu({ routeName, name, title, company, covers, preparedLine, notes, figures, columns, total, rowCount, limit, sheets = [] }) {
    const { t, formatDate, formatNumber, isRtl } = useTranslation();
    const amount = useAmountFormat();
    const [isBusy, setIsBusy] = useState(false);
    const [error, setError] = useState(null);

    const make = async (format) => {
        const { data } = await axios.get(route(`${routeName}.download`), { params: route().params });
        const cells = data.rows.map((row) => columns.map((column) => column.value(row)));
        const totals = columns.map((_, index) => (index === 0 ? t('reports.common.total') : index === columns.length - 1 ? total : null));

        if (format === 'csv') {
            downloadCsv(`${name}.csv`, columns.map((column) => column.header), cells);

            return;
        }

        if (format === 'pdf') {
            const shown = (value, index) => {
                if (value === null || value === undefined) {
                    return '';
                }

                return columns[index].type === 'amount' ? amount(value) : columns[index].type === 'date' ? formatDate(value) : value;
            };

            const blob = await makeReportPdf({
                title,
                company,
                covers,
                preparedLine,
                notes,
                figures,
                columns: columns.map(({ header, width, type }) => ({ header, width, align: type === 'amount' ? 'end' : undefined })),
                rows: cells.map((row) => row.map(shown)),
                totals: totals.map((value, index) => (index === 0 ? value : shown(value, index))),
                pageLabel: (page, pages) => t('reports.payments.download.page', { page, pages }),
                isRtl,
            });

            downloadBlob(`${name}.pdf`, blob);

            return;
        }

        const about = { notes: [covers, ...notes, preparedLine], isRtl };

        downloadBlob(
            `${name}.xlsx`,
            makeWorkbook([
                { ...about, name: title.slice(0, 31), title, columns: columns.map(({ header, type = 'text' }) => ({ header, type })), rows: cells, totals },
                ...sheets.map((sheet) => ({ ...about, ...sheet })),
            ]),
        );
    };

    const download = async (format) => {
        const most = format === 'pdf' ? MAX_PDF_ROWS : limit;

        if (rowCount > most) {
            setError(t(format === 'pdf' ? 'reports.rent.download.tooManyPdf' : 'reports.rent.download.tooMany', { limit: formatNumber(most) }));

            return;
        }

        setError(null);
        setIsBusy(true);

        try {
            await make(format);
        } catch {
            setError(t('reports.payments.download.failed'));
        } finally {
            setIsBusy(false);
        }
    };

    return (
        <div className="flex flex-col items-end gap-2">
            <DropdownMenu>
                <DropdownMenuTrigger render={<Button disabled={isBusy || rowCount === 0} />}>
                    {isBusy ? <Spinner data-icon="inline-start" /> : <DownloadIcon data-icon="inline-start" />}
                    {t(isBusy ? 'reports.payments.download.busy' : 'reports.payments.download.button')}
                    <ChevronDownIcon data-icon="inline-end" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64">
                    <DropdownMenuGroup>
                        <DropdownMenuLabel>{t('reports.rent.download.label')}</DropdownMenuLabel>
                        {[
                            ['pdf', FileTextIcon],
                            ['excel', FileSpreadsheetIcon],
                            ['csv', FileSpreadsheetIcon],
                        ].map(([format, Icon]) => (
                            <DropdownMenuItem key={format} onClick={() => download(format)}>
                                <Icon />
                                {t(`reports.rent.download.${format}`)}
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
