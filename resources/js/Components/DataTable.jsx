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
 */
export default function DataTable({ columns, rows, rowKey = 'id', actions, footer, selection, details }) {
    const { t } = useTranslation();
    const [opened, setOpened] = useState([]);
    const selectedCount = selection ? rows.filter((row) => selection.selected.includes(row[rowKey])).length : 0;
    const hasLeading = Boolean(selection || details);
    const columnCount = columns.length + (selection ? 1 : 0) + (details ? 1 : 0) + (actions ? 1 : 0);

    const toggleDetails = (key) => setOpened((keys) => (keys.includes(key) ? keys.filter((openKey) => openKey !== key) : [...keys, key]));

    const toggle = (key, checked) =>
        selection.onChange(checked ? [...selection.selected, key] : selection.selected.filter((selectedKey) => selectedKey !== key));

    return (
        <Table>
            <TableHeader className={HEADER_BACKGROUND}>
                <TableRow className="hover:bg-transparent">
                    {details && (
                        <TableHead className="w-10 ps-3 pe-0 sm:ps-4 lg:ps-5">
                            <span className="sr-only">{t('leasing.common.details')}</span>
                        </TableHead>
                    )}
                    {selection && (
                        <TableHead className={cn('w-10 pe-0', details ? 'ps-2' : 'ps-4 sm:ps-5 lg:ps-6')}>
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
                        <TableHead className={cn('sticky end-0 w-12 pe-4 sm:pe-5 lg:pe-6', HEADER_BACKGROUND)}>
                            <span className="sr-only">{t('leasing.common.actions')}</span>
                        </TableHead>
                    )}
                </TableRow>
            </TableHeader>
            <TableBody>
                {rows.map((row) => {
                    const isOpen = Boolean(details) && opened.includes(row[rowKey]);

                    return (
                        <Fragment key={row[rowKey]}>
                            <TableRow
                                data-state={selection?.selected.includes(row[rowKey]) ? 'selected' : undefined}
                                className={cn('group/row', ROW_HOVER_BACKGROUND, ROW_SELECTED_BACKGROUND, isOpen && 'border-b-0')}
                            >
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
                                    <TableCell className={cn('w-10 pe-0', details ? 'ps-2' : 'ps-4 sm:ps-5 lg:ps-6')}>
                                        <Checkbox
                                            aria-label={selection.label(row)}
                                            checked={selection.selected.includes(row[rowKey])}
                                            onCheckedChange={(checked) => toggle(row[rowKey], checked)}
                                        />
                                    </TableCell>
                                )}
                                {columns.map((column, index) => (
                                    <TableCell
                                        key={column.id}
                                        className={cn(
                                            'py-3',
                                            edgePadding(index, columns.length, Boolean(actions)),
                                            hasLeading && index === 0 && 'ps-3 sm:ps-3 lg:ps-3',
                                            column.align === 'end' && 'text-end',
                                            column.className,
                                        )}
                                    >
                                        {column.cell(row)}
                                    </TableCell>
                                ))}
                                {actions && (
                                    <TableCell
                                        className={cn(
                                            'sticky end-0 bg-card pe-4 text-end group-hover/row:bg-inherit sm:pe-5 lg:pe-6',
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
