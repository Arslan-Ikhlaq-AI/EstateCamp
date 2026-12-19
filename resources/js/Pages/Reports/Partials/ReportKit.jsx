import FacetFilter from '@/Components/FacetFilter';
import { TextField } from '@/Components/FormFields';
import ListPagination from '@/Components/ListPagination';
import { ListSearch } from '@/Components/ListToolbar';
import PeriodFilter from '@/Components/PeriodFilter';
import PropertyFilter from '@/Components/PropertyFilter';
import { ReportEmpty, useAmountFormat } from '@/Components/ReportLayout';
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
import { useTranslation } from '@/hooks/use-translation';
import { downloadCsv } from '@/lib/csv';
import { downloadBlob } from '@/lib/download';
import { MAX_PDF_ROWS, makeReportPdf } from '@/lib/report-pdf';
import { cn } from '@/lib/utils';
import { makeWorkbook } from '@/lib/xlsx';
import { ChevronDownIcon, CircleAlertIcon, ClockIcon, DownloadIcon, FileSpreadsheetIcon, FileTextIcon, RotateCcwIcon, SlidersHorizontalIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

/**
 * What the reports with filters are made of: the filters card and its
 * controls, the heading over their figures, their lists' pages, and the
 * downloads.
 */

export const PAGE_SIZES = [25, 50, 100];

const APPLY_DELAY_MS = 500;

/**
 * What is being typed into a pair of filter fields. It applies after a
 * pause, and only once `isReady` says the values make sense, so a half
 * typed date or amount never reloads the report.
 */
function useDraft(applied, isReady, onApply) {
    const [draft, setDraft] = useState(applied);
    const timer = useRef(null);

    useEffect(() => {
        if (timer.current === null) {
            setDraft(applied);
        }
        // `applied` is a new object on every render; its values are what matter.
    }, [JSON.stringify(applied)]);

    useEffect(() => () => clearTimeout(timer.current), []);

    const change = (changes) => {
        const next = { ...draft, ...changes };

        setDraft(next);
        clearTimeout(timer.current);
        timer.current = null;

        if (isReady(next)) {
            timer.current = setTimeout(() => {
                timer.current = null;
                onApply(next);
            }, APPLY_DELAY_MS);
        }
    };

    return [draft, change];
}

/**
 * One labelled control of the filters. Every control fills its column at
 * the same height and shape, whichever component draws it.
 */
export function FilterGroup({ label, className, children }) {
    return (
        <div role="group" aria-label={label} className={cn('flex min-w-0 flex-col gap-2', className)}>
            <span className="text-sm leading-snug font-semibold text-slate-800 dark:text-foreground">{label}</span>
            {children}
        </div>
    );
}

// A year is typed digit by digit, so a date counts once its year is a real one.
const isDay = (day) => day >= '2000-01-01';

/**
 * The period's first and last day, to type or pick.
 */
export function DateRange({ period, onChange }) {
    const { t } = useTranslation();
    const [draft, change] = useDraft(
        { from: period.from ?? '', to: period.to ?? '' },
        ({ from, to }) => isDay(from) && isDay(to) && from <= to,
        ({ from, to }) => onChange(`${from}..${to}`),
    );
    const isBackwards = isDay(draft.from) && isDay(draft.to) && draft.to < draft.from;

    return (
        <div className="grid grid-cols-2 gap-3">
            <TextField id="report-from" type="date" label={t('finance.period.from')} value={draft.from} onChange={(from) => change({ from })} inputClassName="tabular-nums" />
            <TextField
                id="report-to"
                type="date"
                label={t('finance.period.to')}
                value={draft.to}
                onChange={(to) => change({ to })}
                inputClassName="tabular-nums"
                error={isBackwards ? t('finance.period.invalidRange') : undefined}
            />
        </div>
    );
}

const isAmount = (value) => value === '' || /^\d{1,12}(\.\d{1,2})?$/.test(value);

/**
 * The smallest and largest amount, to type. `minLabel` and `maxLabel` say which amount it is.
 */
export function AmountRange({ min, max, onChange, minLabel, maxLabel }) {
    const { t } = useTranslation();
    const isBackwards = ({ min, max }) => min !== '' && max !== '' && Number(min) > Number(max);
    const [draft, change] = useDraft({ min, max }, (next) => isAmount(next.min) && isAmount(next.max) && !isBackwards(next), onChange);
    const field = (key) => ({
        id: `report-${key}`,
        type: 'number',
        min: 0,
        step: 'any',
        inputMode: 'decimal',
        label: (key === 'min' ? minLabel : maxLabel) ?? t(`reports.payments.filters.${key}`),
        placeholder: t(`reports.payments.filters.${key}Hint`),
        value: draft[key],
        onChange: (value) => change({ [key]: value }),
        inputClassName: 'tabular-nums',
    });

    return (
        <div className="grid grid-cols-2 gap-3">
            <TextField {...field('min')} />
            <TextField {...field('max')} error={isBackwards(draft) ? t('reports.payments.filters.invalidAmounts') : undefined} />
        </div>
    );
}

/**
 * The report's filters in one card: the controls in an even grid, and under
 * them in a row of its own whatever is picked with buttons (`choices`).
 * `isFour` sets four controls in one line on a wide screen.
 */
export function FilterCard({ isFiltered, onReset, choices, isFour = false, children }) {
    const { t } = useTranslation();

    return (
        <Card className="gap-0 py-0 print:hidden">
            <div className="flex min-h-14 items-center justify-between gap-3 border-b px-4 py-2 sm:px-5 lg:px-6">
                <h2 className="flex items-center gap-2 font-heading text-base font-bold">
                    <SlidersHorizontalIcon className="size-4 text-brand-royal dark:text-brand-cyan" />
                    {t('reports.payments.filters.title')}
                </h2>
                <Button variant="ghost" size="sm" disabled={!isFiltered} onClick={onReset}>
                    <RotateCcwIcon data-icon="inline-start" />
                    {t('properties.filters.clearAll')}
                </Button>
            </div>
            <div className={cn('grid items-start gap-x-6 gap-y-5 px-4 py-5 sm:px-5 md:grid-cols-2 lg:px-6', isFour ? '2xl:grid-cols-4' : '2xl:grid-cols-3')}>{children}</div>
            {choices && <div className="flex flex-wrap items-start gap-x-10 gap-y-5 border-t px-4 py-5 sm:px-5 lg:px-6">{choices}</div>}
        </Card>
    );
}

/** `options` are PeriodFilter's own, such as which periods are offered. */
export function PeriodField({ period, onChange, ...options }) {
    const { t } = useTranslation();

    return (
        <FilterGroup label={t('finance.period.label')}>
            <PeriodFilter
                period={period}
                onChange={onChange}
                {...options}
                className="w-full [&>[aria-haspopup]]:min-w-0 [&>[aria-haspopup]]:flex-1 [&>[aria-haspopup]]:justify-start [&>[aria-haspopup]]:overflow-hidden [&>[aria-haspopup]]:rounded-xl [&>[aria-haspopup]]:px-3 [&>[aria-haspopup]>svg:last-child]:ms-auto"
            />
        </FilterGroup>
    );
}

/** One property or all of them; `labels` renames it for another kind of place. */
export function PropertyField({ properties, chosen, onChange, labels }) {
    const { t } = useTranslation();

    return (
        <FilterGroup label={labels?.label ?? t('finance.overview.property.label')} className="[&_[data-slot=input-group]]:w-full">
            <PropertyFilter properties={properties} chosen={chosen} onChange={onChange} labels={labels} />
        </FilterGroup>
    );
}

export function SearchField({ id, list, placeholder }) {
    const { t } = useTranslation();
    const label = t('reports.payments.filters.search');

    return (
        <FilterGroup label={label}>
            <ListSearch id={id} value={list.search} onChange={list.setSearch} placeholder={placeholder} label={label} isLoading={list.isLoading} className="h-10 w-full rounded-xl" />
        </FilterGroup>
    );
}

/** Several of a long list of options, from a menu. */
export function MenuField({ label, anyLabel, options, selected, onChange }) {
    const title = selected.length === 0 ? anyLabel : selected.length === 1 ? options.find((option) => option.value === selected[0])?.label : label;

    return (
        <FilterGroup label={label} className="[&>button]:h-10 [&>button]:justify-start [&>button]:overflow-hidden [&>button]:rounded-xl [&>button]:px-3">
            <FacetFilter title={title} options={options} selected={selected} onChange={onChange} />
        </FilterGroup>
    );
}

/** Any of a few options, each a button with how many it would show. */
export function ButtonsField({ label, options, selected, onChange }) {
    const { formatNumber } = useTranslation();

    return (
        <FilterGroup label={label}>
            <div className="flex flex-wrap gap-2">
                {options.map(({ value, label: name, icon: Icon, count }) => {
                    const isChosen = selected.includes(value);

                    return (
                        <Button
                            key={value}
                            variant={isChosen ? 'default' : 'outline'}
                            aria-pressed={isChosen}
                            onClick={() => onChange(isChosen ? selected.filter((item) => item !== value) : [...selected, value])}
                        >
                            {Icon && <Icon data-icon="inline-start" />}
                            {name}
                            {count !== undefined && <span className={cn('text-xs tabular-nums', isChosen ? 'opacity-80' : 'text-muted-foreground')}>{formatNumber(count)}</span>}
                        </Button>
                    );
                })}
            </div>
        </FilterGroup>
    );
}

/** One of a few options, side by side. */
export function ToggleField({ label, options, value, onChange }) {
    return (
        <FilterGroup label={label}>
            <ToggleGroup variant="outline" spacing={0} value={[value]} onValueChange={([next]) => next !== undefined && onChange(next)} aria-label={label}>
                {options.map((option) => (
                    <ToggleGroupItem key={option.value} value={option.value} className="h-10 px-4!">
                        {option.label}
                    </ToggleGroupItem>
                ))}
            </ToggleGroup>
        </FilterGroup>
    );
}

/** The heading over a report's figures: what they cover, and when and by whom it was prepared. */
export function FiguresHeading({ id, title, covers, preparedLine }) {
    return (
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
            <div className="flex flex-col gap-0.5">
                <h2 id={id} className="font-heading text-lg font-bold">
                    {title}
                </h2>
                <p className="text-sm text-muted-foreground">{covers}</p>
            </div>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground print:hidden">
                <ClockIcon className="size-3.5" />
                {preparedLine}
            </span>
        </div>
    );
}

export function ReportPages({ paginator, list }) {
    return (
        <div className="px-4 pt-4 sm:px-5 lg:px-6 print:[&_button]:hidden">
            <ListPagination
                paginator={paginator}
                perPage={list.query.perPage}
                options={PAGE_SIZES}
                onPageChange={(page) => list.visit({}, page)}
                onPerPageChange={(perPage) => list.visit({ perPage })}
            />
        </div>
    );
}

/** A list with nothing in it, and the way back to everything. */
export function NothingFound({ onReset, children }) {
    const { t } = useTranslation();

    return (
        <div className="flex flex-col items-center gap-4">
            <div className="w-full">
                <ReportEmpty>{children}</ReportEmpty>
            </div>
            <Button variant="outline" onClick={onReset}>
                {t('properties.filters.clearAll')}
            </Button>
        </div>
    );
}

/** A line of a download's table that heads the lines under it. */
export const headingLine = (...cells) => Object.assign(cells, { isHeading: true });

/** What a report is narrowed to, in words: `[label, value]` pairs, leaving out the empty ones. */
export const inWords = (pairs) =>
    pairs
        .filter((pair) => pair && pair[1])
        .map(([label, value]) => `${label}: ${value}`)
        .join(' · ');

/**
 * Everything the filters show as a PDF, an Excel workbook or a CSV,
 * whatever page is on screen. `load` gets the tables once a format is
 * chosen: a list of `{ name, columns, rows, totals, inPdf }`, the first
 * the main one. Columns are `{ header, width, type }`, where `type` is
 * text, date, count or amount and `width` the share of the PDF's page in
 * parts of the whole (0 leaves the column to the spreadsheet). The workbook has a
 * sheet for each table, the CSV the first, and the PDF the first followed
 * by those with `inPdf`: a list of its lines laid out under the first's columns.
 */
export function ReportDownload({ fileName, title, company, covers, preparedLine, notes, figures, rowCount, limit = Infinity, load }) {
    const { t, formatDate, formatNumber, isRtl } = useTranslation();
    const amount = useAmountFormat();
    const [isBusy, setIsBusy] = useState(false);
    const [error, setError] = useState(null);

    const make = async (format) => {
        const tables = await load();
        const [main] = tables;

        if (format === 'csv') {
            downloadCsv(`${fileName}.csv`, main.columns.map((column) => column.header), main.rows);

            return;
        }

        if (format === 'excel') {
            downloadBlob(
                `${fileName}.xlsx`,
                makeWorkbook(tables.map((table) => ({ name: table.name, title: table.name === main.name ? title : table.name, notes: [covers, ...notes, preparedLine].filter(Boolean), isRtl, columns: table.columns.map(({ header, type }) => ({ header, type, width: type === undefined ? 24 : undefined })), rows: table.rows, totals: table.totals }))),
            );

            return;
        }

        const shown = main.columns.map((_, index) => index).filter((index) => main.columns[index].width !== 0);
        const room = shown.reduce((sum, index) => sum + main.columns[index].width, 0);
        const headings = [];
        const print = (values) => {
            const cells = shown.map((index) => {
                const value = values[index];

                if (value === null || value === undefined || typeof value === 'string') {
                    return value && main.columns[index].type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDate(value) : (value ?? '');
                }

                return main.columns[index].type === 'amount' ? amount(value) : formatNumber(value);
            });

            if (values.isHeading) {
                headings.push(cells);
            }

            return cells;
        };
        const under = tables.slice(1).filter((table) => table.inPdf);
        const lines = [...main.rows, ...(under.length > 0 && main.totals ? [main.totals] : []), ...under.flatMap((table) => [[], ...table.inPdf])];

        downloadBlob(
            `${fileName}.pdf`,
            await makeReportPdf({
                title,
                company,
                covers,
                preparedLine,
                notes: notes.filter(Boolean),
                figures,
                columns: shown.map((index) => ({ header: main.columns[index].header, width: (main.columns[index].width / room) * 100, align: ['amount', 'count'].includes(main.columns[index].type) ? 'end' : undefined })),
                // The PDF closes on its last line in bold: the totals, or the last of the lines under them.
                rows: (under.length > 0 || !main.totals ? lines.slice(0, -1) : lines).map(print),
                totals: print(under.length > 0 || !main.totals ? lines.at(-1) : main.totals),
                pageLabel: (page, pages) => t('reports.payments.download.page', { page, pages }),
                isRtl,
                headings,
            }),
        );
    };

    const download = async (format) => {
        const most = format === 'pdf' ? MAX_PDF_ROWS : limit;

        if (rowCount > most) {
            setError(t(format === 'pdf' ? 'reports.kit.tooManyPdf' : 'reports.kit.tooMany', { limit: formatNumber(most) }));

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
                        <DropdownMenuLabel>{t('reports.kit.everything')}</DropdownMenuLabel>
                        {[
                            ['pdf', FileTextIcon],
                            ['excel', FileSpreadsheetIcon],
                            ['csv', FileSpreadsheetIcon],
                        ].map(([format, Icon]) => (
                            <DropdownMenuItem key={format} onClick={() => download(format)}>
                                <Icon />
                                {t(`reports.kit.${format}`)}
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
