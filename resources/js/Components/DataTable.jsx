import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { ChevronRightIcon } from 'lucide-react';
import { Fragment, useState } from 'react';

// Solid equivalents of the header and hover tints, so the pinned actions
// column matches the row it sits on while the rest of the table scrolls under it.
const HEADER_BACKGROUND = 'bg-[color-mix(in_oklab,var(--color-brand-cyan)_5%,var(--card))]';
const ROW_HOVER_BACKGROUND = 'hover:bg-[color-mix(in_oklab,var(--color-brand-cyan)_7%,var(--card))]';
const ROW_SELECTED_BACKGROUND = 'data-[state=selected]:bg-[color-mix(in_oklab,var(--color-brand-cyan)_9%,var(--card))]';
const PINNED_SELECTED_BACKGROUND = 'group-data-[state=selected]/row:bg-[color-mix(in_oklab,var(--color-brand-cyan)_9%,var(--card))]';

// Spreadsheet look without the grid: no lines between cells or rows, every
// other row faintly shaded (a solid colour, so the pinned actions column
// matches it), quiet row numbers, and a header and totals row washed in
// the colour of the section around the table (`--section-tint`, the brand
// blue elsewhere).
const SHEET_CELL = 'py-2.5';
const SHEET_CHECKBOX = '[&:has([role=checkbox])]:pe-3';
const SHEET_GUTTER = 'w-10 px-0 text-center text-xs text-muted-foreground/60 tabular-nums';
const SHEET_HEADER_BACKGROUND = 'bg-[color-mix(in_oklab,var(--section-tint,var(--color-brand-blue))_7%,var(--card))]';
const SHEET_HEADER = cn(SHEET_HEADER_BACKGROUND, '[&_tr]:border-b-0');
const SHEET_HEADER_TEXT = 'text-[color-mix(in_oklab,var(--section-tint,var(--color-brand-blue))_70%,var(--foreground))]';
const SHEET_ROW = 'border-b-0 even:bg-[color-mix(in_oklab,var(--foreground)_2.2%,var(--card))]';
const SHEET_PINNED_EVEN = 'group-even/row:bg-[color-mix(in_oklab,var(--foreground)_2.2%,var(--card))]';
const SHEET_TOTALS =
    'border-0 border-t border-[color-mix(in_oklab,var(--section-tint,var(--color-brand-blue))_18%,var(--card))] bg-[color-mix(in_oklab,var(--section-tint,var(--color-brand-blue))_9%,var(--card))] text-heading hover:bg-[color-mix(in_oklab,var(--section-tint,var(--color-brand-blue))_9%,var(--card))]';

// The first and last columns line up with the card's own padding.
const edgePadding = (index, count, hasActions) =>
    cn(index === 0 && 'ps-4 sm:ps-5 lg:ps-6', index === count - 1 && !hasActions && 'pe-4 sm:pe-5 lg:pe-6');

/**
 * A plain table: `columns` are `{ id, header, cell: (row) => node, align?, className? }`.
 * `actions(row)` adds a pinned last column, such as a "more" menu or a button.
 * `selection` adds a first column of checkboxes: `{ selected: keys[], onChange: (keys) => void,
 * label: (row) => string, allLabel: string }`.
 * `details` adds a first column of chevrons that open a short summary under a row:
 * `{ render: (row) => node, label: (row) => string }`.
 * `variant="sheet"` reads like a spreadsheet: tighter rows, lines between
 * the cells and each row numbered. `totals` adds a last row with what each
 * column shows by its id, such as the sum of the amounts.
 */
export default function DataTable({ columns, rows, rowKey = 'id', actions, footer, selection, details, variant = 'default', totals }) {
    const { t, formatNumber } = useTranslation();
    const [opened, setOpened] = useState([]);
    const isSheet = variant === 'sheet';
    const selectedCount = selection ? rows.filter((row) => selection.selected.includes(row[rowKey])).length : 0;
    const hasLeading = Boolean(selection || details || isSheet);
    const columnCount = columns.length + (selection ? 1 : 0) + (details ? 1 : 0) + (isSheet ? 1 : 0) + (actions ? 1 : 0);
    const leadingPadding = details ? 'ps-2' : isSheet ? 'ps-3' : 'ps-4 sm:ps-5 lg:ps-6';
    const cellClass = (column, index) =>
        cn(
            isSheet ? SHEET_CELL : 'py-3',
            edgePadding(index, columns.length, Boolean(actions)),
            hasLeading && index === 0 && 'ps-3 sm:ps-3 lg:ps-3',
            column.align === 'end' && 'text-end',
            column.className,
        );

    const toggleDetails = (key) => setOpened((keys) => (keys.includes(key) ? keys.filter((openKey) => openKey !== key) : [...keys, key]));

    const toggle = (key, checked) =>
        selection.onChange(checked ? [...selection.selected, key] : selection.selected.filter((selectedKey) => selectedKey !== key));

    return (
        <Table>
            <TableHeader className={isSheet ? SHEET_HEADER : HEADER_BACKGROUND}>
                <TableRow className="hover:bg-transparent">
                    {isSheet && <TableHead className={cn(SHEET_GUTTER, SHEET_HEADER_TEXT, 'h-10 opacity-70')}>#</TableHead>}
                    {details && (
                        <TableHead className="w-10 ps-3 pe-0 sm:ps-4 lg:ps-5">
                            <span className="sr-only">{t('leasing.common.details')}</span>
                        </TableHead>
                    )}
                    {selection && (
                        <TableHead className={cn('w-10 pe-0', leadingPadding, isSheet && SHEET_CHECKBOX)}>
                            <Checkbox
                                aria-label={selection.allLabel}
                                checked={rows.length > 0 && selectedCount === rows.length}
                                onCheckedChange={(checked) => selection.onChange(checked ? rows.map((row) => row[rowKey]) : [])}
                            />
                        </TableHead>
                    )}
                    {columns.map((column, index) => (
                        <TableHead
                            key={column.id}
                            className={cn(
                                isSheet && cn('h-10 text-xs font-bold tracking-[0.05em] uppercase', SHEET_HEADER_TEXT),
                                edgePadding(index, columns.length, Boolean(actions)),
                                hasLeading && index === 0 && 'ps-3 sm:ps-3 lg:ps-3',
                                column.align === 'end' && 'text-end',
                                column.className,
                            )}
                        >
                            {column.header}
                        </TableHead>
                    ))}
                    {actions && (
                        <TableHead className={cn('sticky end-0 w-12 pe-4 sm:pe-5 lg:pe-6', isSheet ? SHEET_HEADER_BACKGROUND : HEADER_BACKGROUND)}>
                            <span className="sr-only">{t('leasing.common.actions')}</span>
                        </TableHead>
                    )}
                </TableRow>
            </TableHeader>
            <TableBody>
                {rows.map((row, rowIndex) => {
                    const isOpen = Boolean(details) && opened.includes(row[rowKey]);

                    return (
                        <Fragment key={row[rowKey]}>
                            <TableRow
                                data-state={selection?.selected.includes(row[rowKey]) ? 'selected' : undefined}
                                className={cn('group/row', isSheet && SHEET_ROW, ROW_HOVER_BACKGROUND, ROW_SELECTED_BACKGROUND, isOpen && 'border-b-0')}
                            >
                                {isSheet && <TableCell className={SHEET_GUTTER}>{formatNumber(rowIndex + 1)}</TableCell>}
                                {details && (
                                    <TableCell className="w-10 ps-3 pe-0 sm:ps-4 lg:ps-5">
                                        <Button
                                            variant="ghost"
                                            size="icon-sm"
                                            aria-expanded={isOpen}
                                            aria-label={details.label(row)}
                                            onClick={() => toggleDetails(row[rowKey])}
                                            className="text-muted-foreground"
                                        >
                                            <ChevronRightIcon className={cn('transition-transform duration-200 rtl:-scale-x-100', isOpen && 'rotate-90 rtl:-rotate-90')} />
                                        </Button>
                                    </TableCell>
                                )}
                                {selection && (
                                    <TableCell className={cn('w-10 pe-0', leadingPadding, isSheet && SHEET_CHECKBOX)}>
                                        <Checkbox
                                            aria-label={selection.label(row)}
                                            checked={selection.selected.includes(row[rowKey])}
                                            onCheckedChange={(checked) => toggle(row[rowKey], checked)}
                                        />
                                    </TableCell>
                                )}
                                {columns.map((column, index) => (
                                    <TableCell key={column.id} className={cellClass(column, index)}>
                                        {column.cell(row)}
                                    </TableCell>
                                ))}
                                {actions && (
                                    <TableCell
                                        className={cn(
                                            'sticky end-0 bg-card pe-4 text-end group-hover/row:bg-inherit sm:pe-5 lg:pe-6',
                                            isSheet && cn('py-1', SHEET_PINNED_EVEN),
                                            PINNED_SELECTED_BACKGROUND,
                                        )}
                                    >
                                        {actions(row)}
                                    </TableCell>
                                )}
                            </TableRow>
                            {isOpen && (
                                <TableRow className="bg-muted/40 hover:bg-muted/40">
                                    <TableCell colSpan={columnCount} className="ps-14 pe-4 pt-0 pb-3 whitespace-normal sm:ps-[3.75rem] sm:pe-5 lg:ps-16 lg:pe-6">
                                        <div className="animate-in duration-200 fade-in slide-in-from-top-1">{details.render(row)}</div>
                                    </TableCell>
                                </TableRow>
                            )}
                        </Fragment>
                    );
                })}
                {totals && (
                    <TableRow className={cn('font-semibold', isSheet ? SHEET_TOTALS : 'border-t bg-muted/40 hover:bg-muted/40')}>
                        {isSheet && <TableCell className={SHEET_GUTTER} />}
                        {details && <TableCell />}
                        {selection && <TableCell className={cn(isSheet && SHEET_CHECKBOX)} />}
                        {columns.map((column, index) => (
                            <TableCell key={column.id} className={cellClass(column, index)}>
                                {totals[column.id] ?? null}
                            </TableCell>
                        ))}
                        {actions && <TableCell className="sticky end-0 bg-inherit" />}
                    </TableRow>
                )}
                {footer}
            </TableBody>
        </Table>
    );
}

/**
 * A totals row for a DataTable's `footer`: `values` holds what each column
 * shows by its id, the first usually naming the row.
 */
export function TotalsRow({ columns, values }) {
    return (
        <TableRow className="border-t-2 bg-muted/40 font-semibold hover:bg-muted/40">
            {columns.map((column, index) => (
                <TableCell key={column.id} className={cn('py-3', edgePadding(index, columns.length, false), column.align === 'end' && 'text-end', column.className)}>
                    {values[column.id] ?? null}
                </TableCell>
            ))}
        </TableRow>
    );
}
