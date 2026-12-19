import DataTable, { TotalsRow } from '@/Components/DataTable';
import { CASH_CATEGORIES, CASH_IN, CASH_OUT, EXPENSE_TYPE_ICONS, INCOME_TYPE_ICONS, presentCategories } from '@/Components/FinanceBadges';
import { MonthlyAreaChart } from '@/Components/ReportCharts';
import { Amount, ReportEmpty, ReportSection, ShareBar, useAmountFormat } from '@/Components/ReportLayout';
import { useCalendarFormat } from '@/Components/StaffBadges';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { ArrowDownLeftIcon, ArrowUpRightIcon, CoinsIcon, ReceiptIcon } from 'lucide-react';
import { headingLine } from './ReportKit';

/**
 * What the income & expenditure report and the standard report share: the
 * statement itself, from income and expenditure by kind and type down to
 * the profit, and the same money by month and by property.
 */

export const STATEMENT_IN = CASH_IN;
export const STATEMENT_OUT = CASH_OUT.flatMap((category) => (category === 'other_payment' ? ['bill', category] : [category]));

/** The name of a type of bill, expense or other income. */
export function useTypeName() {
    const { t } = useTranslation();

    return ({ category, type }) => {
        if (type === 'other_charges') {
            return t('reports.statement.otherCharges');
        }

        return t(category === 'property_income' ? `finance.propertyIncome.types.${type}` : `finance.otherPayments.types.${type}`);
    };
}

const typeIcon = ({ category, type }) => (category === 'property_income' ? INCOME_TYPE_ICONS[type] : category === 'rental_payment' ? CoinsIcon : EXPENSE_TYPE_ICONS[type]) ?? ReceiptIcon;

const has = (values) => values.amount !== 0 || (values.against ?? 0) !== 0;
const add = (rows) => ({ amount: rows.reduce((sum, row) => sum + row.amount, 0), against: rows.reduce((sum, row) => sum + (row.against ?? 0), 0) });

/**
 * The statement as lines to show or download. `statement` has each kind's
 * figures and `types` those of the types within a kind; `read` picks from
 * either `{ amount, against, detail }`, where `against` is what the amount
 * is set beside. Kinds with nothing on either side are left out.
 */
export function useStatementLines({ statement, types, read, kindName }) {
    const { t } = useTranslation();
    const typeName = useTypeName();

    const part = (key, categories) => {
        const lines = categories.map((category) => ({ key: category, kind: 'line', side: key, category, label: kindName(category), ...read(statement[category], category) })).filter(has);
        const total = add(lines);

        return {
            total,
            lines: [
                { key, kind: 'heading', side: key, label: t(key === 'in' ? 'reports.statement.income' : 'reports.statement.expenditure') },
                ...lines.flatMap((line) => [
                    line,
                    ...types
                        .filter((type) => type.category === line.category)
                        .map((type) => ({ key: `${type.category}.${type.type}`, kind: 'type', side: key, icon: typeIcon(type), label: typeName(type), ...read(type, type.category) }))
                        .filter(has),
                ]),
                { key: `${key}-total`, kind: 'total', side: key, label: t(key === 'in' ? 'reports.statement.totalIncome' : 'reports.statement.totalExpenditure'), ...total },
            ],
        };
    };

    const received = part('in', presentCategories(STATEMENT_IN, statement));
    const paidOut = part('out', presentCategories(STATEMENT_OUT, statement));
    const profit = { amount: received.total.amount - paidOut.total.amount, against: received.total.against - paidOut.total.against };
    const isEmpty = received.lines.length + paidOut.lines.length === 4;

    return { lines: [...received.lines, ...paidOut.lines], received: received.total, paidOut: paidOut.total, profit, isEmpty };
}

const EDGE_START = 'ps-4 sm:ps-5 lg:ps-6';
const EDGE_END = 'pe-4 sm:pe-5 lg:pe-6';
// On a phone the amounts matter most, so these columns wait for a wider screen.
const WIDE_ONLY = 'hidden md:table-cell print:table-cell';
const SIDES = {
    in: { icon: ArrowDownLeftIcon, color: 'var(--cash-in)' },
    out: { icon: ArrowUpRightIcon, color: 'var(--cash-out)' },
};

/**
 * The statement as a table. `columns` heads the amount and, when given,
 * what it is set against; `extra` is a last column `{ header, cell(line) }`.
 */
export function StatementTable({ statement, columns, extra }) {
    const { t, formatPercent } = useTranslation();
    const amount = useAmountFormat();
    const { lines, received, paidOut, profit, isEmpty } = statement;
    const span = 4 + (columns.against ? 1 : 0) + (extra ? 1 : 0);
    const lastPadding = (isLast) => (isLast ? EDGE_END : 'max-md:pe-4');

    if (isEmpty) {
        return (
            <div className="px-4 sm:px-5 lg:px-6">
                <ReportEmpty>{t('reports.statement.empty')}</ReportEmpty>
            </div>
        );
    }

    return (
        <Table>
            <TableHeader className="bg-[color-mix(in_oklab,var(--color-brand-cyan)_5%,var(--card))]">
                <TableRow className="hover:bg-transparent">
                    <TableHead className={EDGE_START}>{t('reports.statement.columns.item')}</TableHead>
                    <TableHead className={WIDE_ONLY}>{t('reports.statement.columns.detail')}</TableHead>
                    <TableHead className={cn('w-48', WIDE_ONLY)}>{t('reports.statement.columns.share')}</TableHead>
                    <TableHead className={cn('text-end', lastPadding(!columns.against && !extra))}>{columns.amount}</TableHead>
                    {columns.against && <TableHead className={cn('text-end', lastPadding(!extra))}>{columns.against}</TableHead>}
                    {extra && <TableHead className={cn('text-end', WIDE_ONLY, EDGE_END)}>{extra.header}</TableHead>}
                </TableRow>
            </TableHeader>
            <TableBody>
                {lines.map((line) => {
                    const side = SIDES[line.side];

                    if (line.kind === 'heading') {
                        return (
                            <TableRow key={line.key} className="border-b-0 hover:bg-transparent">
                                <TableCell colSpan={span} className={cn('pt-5 pb-2', EDGE_START)}>
                                    <span className="flex items-center gap-2.5 font-heading text-base font-bold">
                                        <span
                                            className="flex size-7 items-center justify-center rounded-lg print:[print-color-adjust:exact]"
                                            style={{ color: side.color, backgroundColor: `color-mix(in oklab, ${side.color} 14%, transparent)` }}
                                        >
                                            <side.icon className="size-4 rtl:-scale-x-100" />
                                        </span>
                                        {line.label}
                                    </span>
                                </TableCell>
                            </TableRow>
                        );
                    }

                    const isType = line.kind === 'type';
                    const isTotal = line.kind === 'total';
                    const category = CASH_CATEGORIES[line.category];
                    const Icon = isType ? line.icon : category?.icon;
                    const whole = line.side === 'in' ? received.amount : paidOut.amount;
                    const share = whole > 0 ? (line.amount / whole) * 100 : 0;

                    return (
                        <TableRow key={line.key} className={cn('border-t border-b-0', isType && 'border-t-0 text-muted-foreground', isTotal && 'bg-muted/40 font-semibold hover:bg-muted/40')}>
                            <TableCell className={cn(isType ? 'py-1.5 ps-10 sm:ps-15 lg:ps-16' : cn('py-3', EDGE_START))}>
                                <span className="flex items-center gap-2.5">
                                    {Icon && <Icon className={cn('shrink-0', isType ? 'size-3.5' : 'size-4')} style={isType ? undefined : { color: category.color }} />}
                                    <span className={cn(line.kind === 'line' && 'font-medium')}>{line.label}</span>
                                </span>
                            </TableCell>
                            <TableCell className={cn('whitespace-nowrap text-muted-foreground', WIDE_ONLY, isType ? 'py-1.5 text-xs' : 'py-3')}>{line.detail}</TableCell>
                            <TableCell className={cn(WIDE_ONLY, isType ? 'py-1.5' : 'py-3')}>
                                {line.kind === 'line' && (
                                    <span className="flex items-center gap-2">
                                        <ShareBar value={share} max={100} color={category.color} className="max-w-28" />
                                        <span className="w-12 text-end text-xs tabular-nums">{formatPercent(share)}</span>
                                    </span>
                                )}
                            </TableCell>
                            <TableCell className={cn('text-end', isType ? 'py-1.5' : 'py-3', lastPadding(!columns.against && !extra))}>
                                <Amount value={line.amount} className={cn(line.kind === 'line' && 'font-medium')} />
                            </TableCell>
                            {columns.against && (
                                <TableCell className={cn('text-end', isType ? 'py-1.5' : 'py-3', !isTotal && 'text-muted-foreground', lastPadding(!extra))}>
                                    <Amount value={line.against ?? 0} />
                                </TableCell>
                            )}
                            {extra && <TableCell className={cn('text-end', WIDE_ONLY, isType ? 'py-1.5' : 'py-3', EDGE_END)}>{extra.cell(line)}</TableCell>}
                        </TableRow>
                    );
                })}
                <TableRow className="border-t-2 bg-[color-mix(in_oklab,var(--color-brand-blue)_9%,var(--card))] text-base font-bold hover:bg-[color-mix(in_oklab,var(--color-brand-blue)_9%,var(--card))] print:[print-color-adjust:exact]">
                    <TableCell className={cn('py-4', EDGE_START)}>{t('reports.statement.profit')}</TableCell>
                    <TableCell colSpan={2} className={WIDE_ONLY} />
                    <TableCell className={cn('py-4 text-end tabular-nums', profit.amount < 0 && 'text-destructive', lastPadding(!columns.against && !extra))}>{amount(profit.amount)}</TableCell>
                    {columns.against && <TableCell className={cn('py-4 text-end tabular-nums', profit.against < 0 && 'text-destructive', lastPadding(!extra))}>{amount(profit.against)}</TableCell>}
                    {extra && <TableCell className={cn('py-4 text-end', WIDE_ONLY, EDGE_END)}>{extra.cell({ key: 'profit', kind: 'profit', side: 'in', ...profit })}</TableCell>}
                </TableRow>
            </TableBody>
        </Table>
    );
}

/** The columns that close a table of income and expenditure. */
function useMoneyColumns() {
    const { t } = useTranslation();
    const amount = useAmountFormat();
    const signed = (value) => <span className={cn('font-semibold tabular-nums', value < 0 && 'text-destructive')}>{amount(value)}</span>;

    return {
        columns: [
            { id: 'in', header: t('reports.statement.totalIncome'), align: 'end', className: 'whitespace-normal', cell: (row) => <Amount value={row.in} className="font-medium" /> },
            { id: 'out', header: t('reports.statement.totalExpenditure'), align: 'end', className: 'whitespace-normal', cell: (row) => <Amount value={row.out} className="font-medium" /> },
            { id: 'profit', header: t('reports.statement.profit'), align: 'end', cell: (row) => signed(row.in - row.out) },
        ],
        totals: (rows) => {
            const [received, paidOut] = ['in', 'out'].map((key) => rows.reduce((sum, row) => sum + row[key], 0));

            return { in: amount(received), out: amount(paidOut), profit: signed(received - paidOut) };
        },
    };
}

/**
 * Income and expenditure in each month as a chart, then by kind as a table.
 */
export function StatementMonths({ months, categories, kindName, amountsIn, money }) {
    const { t } = useTranslation();
    const { formatMonth } = useCalendarFormat();
    const amount = useAmountFormat();
    const closing = useMoneyColumns();
    const sum = (read) => months.reduce((total, month) => total + read(month), 0);
    const shown = categories.filter((category) => months.some((month) => month.categories[category] !== 0));
    const columns = [
        { id: 'month', header: t('reports.common.columns.month'), cell: (row) => <span className="font-medium whitespace-nowrap">{formatMonth(row.month)}</span> },
        ...shown.map((category) => ({ id: category, header: kindName(category), align: 'end', className: 'whitespace-normal', cell: (row) => <Amount value={row.categories[category]} /> })),
        ...closing.columns,
    ];
    const description = t('reports.statement.months.description', { from: formatMonth(months[0].month), to: formatMonth(months.at(-1).month) });

    return (
        <ReportSection title={t('reports.statement.months.title')} description={`${description} ${amountsIn}`} contentClassName="flex flex-col gap-6 px-0">
            <div className="px-4 sm:px-5 lg:px-6">
                <MonthlyAreaChart
                    data={months}
                    valueFormatter={money}
                    series={[
                        { key: 'in', label: t('reports.statement.income'), color: 'var(--cash-in)', total: money(sum((month) => month.in)) },
                        { key: 'out', label: t('reports.statement.expenditure'), color: 'var(--cash-out)', total: money(sum((month) => month.out)) },
                    ]}
                />
            </div>
            <DataTable
                columns={columns}
                rows={months}
                rowKey="month"
                footer={
                    <TotalsRow
                        columns={columns}
                        values={{ month: t('reports.common.total'), ...Object.fromEntries(shown.map((category) => [category, amount(sum((month) => month.categories[category]))])), ...closing.totals(months) }}
                    />
                }
            />
        </ReportSection>
    );
}

/**
 * Income and expenditure of each property, with what belongs to none last.
 */
export function StatementProperties({ properties, amountsIn }) {
    const { t } = useTranslation();
    const closing = useMoneyColumns();
    const columns = [
        {
            id: 'property',
            header: t('reports.common.columns.property'),
            cell: (row) =>
                row.id === null ? (
                    <span className="text-muted-foreground">{t('reports.summary.elsewhere')}</span>
                ) : (
                    <Link href={route('properties.show', row.id)} className="flex flex-col items-start underline-offset-4 hover:text-brand-ink hover:underline">
                        <span dir="auto" className="font-medium">
                            {row.name}
                        </span>
                        <span className="text-xs text-muted-foreground">{row.code}</span>
                    </Link>
                ),
        },
        ...closing.columns,
    ];

    return (
        <ReportSection title={t('reports.statement.properties.title')} description={`${t('reports.statement.properties.description')} ${amountsIn}`} flush>
            <DataTable
                columns={columns}
                rows={properties.map((row) => ({ ...row, key: row.id ?? 'elsewhere' }))}
                rowKey="key"
                footer={<TotalsRow columns={columns} values={{ property: t('reports.common.total'), ...closing.totals(properties) }} />}
            />
        </ReportSection>
    );
}

/**
 * The statement, the months and the properties as a download's tables. The
 * first holds the statement under `columns` (the amount's heading, and what
 * it is set against when there is something); `others` go between it and the months.
 */
export function useStatementTables({ statement, columns, months, categories, properties, kindName }) {
    const { t } = useTranslation();
    const { formatMonth } = useCalendarFormat();
    const amount = useAmountFormat();

    return ({ name, others = [] }) => {
        const total = t('reports.common.total');
        const closing = [t('reports.statement.totalIncome'), t('reports.statement.totalExpenditure'), t('reports.statement.profit')].map((header) => ({ header, type: 'amount' }));
        const money = (row) => [row.in, row.out, row.in - row.out];
        const sumOf = (rows) => ['in', 'out'].reduce((sum, key) => ({ ...sum, [key]: rows.reduce((all, row) => all + row[key], 0) }), {});
        const against = (value) => (columns.against ? (value ?? 0) : null);
        const inWords = (row) => t('reports.statement.inAndOut', { received: amount(row.in), paidOut: amount(row.out) });
        const block = (title, rows, label) => [headingLine(title, '', t('reports.statement.profit')), ...rows.map((row) => [label(row), inWords(row), row.in - row.out, null]), [total, inWords(sumOf(rows)), sumOf(rows).in - sumOf(rows).out, null]];
        const propertyName = (row) => row.name ?? t('reports.summary.elsewhere');
        const monthsTitle = t('reports.statement.months.title');
        const propertiesTitle = t('reports.statement.properties.title');

        return [
            {
                name,
                columns: [
                    { header: t('reports.statement.columns.item'), width: 34 },
                    { header: t('reports.statement.columns.detail'), width: columns.against ? 34 : 46 },
                    { header: columns.amount, width: columns.against ? 16 : 20, type: 'amount' },
                    { header: columns.against ?? '', width: columns.against ? 16 : 0, type: 'amount' },
                ],
                rows: [
                    ...statement.lines.map((line) => {
                        if (line.kind === 'heading') {
                            return headingLine(line.label, '', null, null);
                        }

                        const cells = [line.kind === 'type' ? `\u2003– ${line.label}` : line.label, line.detail ?? '', line.amount, against(line.against)];

                        return line.kind === 'total' ? headingLine(...cells) : cells;
                    }),
                    headingLine(t('reports.statement.profit'), '', statement.profit.amount, against(statement.profit.against)),
                ],
            },
            ...others,
            {
                name: monthsTitle,
                columns: [{ header: t('reports.common.columns.month') }, ...categories.map((category) => ({ header: kindName(category), type: 'amount' })), ...closing],
                rows: months.map((row) => [formatMonth(row.month), ...categories.map((category) => row.categories[category]), ...money(row)]),
                totals: [total, ...categories.map((category) => months.reduce((sum, row) => sum + row.categories[category], 0)), ...money(sumOf(months))],
                inPdf: block(monthsTitle, months, (row) => formatMonth(row.month)),
            },
            ...(properties.length > 0
                ? [
                      {
                          name: propertiesTitle,
                          columns: [{ header: t('reports.common.columns.property') }, ...closing],
                          rows: properties.map((row) => [propertyName(row), ...money(row)]),
                          totals: [total, ...money(sumOf(properties))],
                          inPdf: block(propertiesTitle, properties, propertyName),
                      },
                  ]
                : []),
        ];
    };
}
