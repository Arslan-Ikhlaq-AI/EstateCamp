import DataTable, { TotalsRow } from '@/Components/DataTable';
import { METHOD_ICONS } from '@/Components/FinanceBadges';
import { SortMenu } from '@/Components/ListToolbar';
import { usePeriodLabel } from '@/Components/PeriodFilter';
import ReportLayout, { Amount, ReportSection, useAmountFormat } from '@/Components/ReportLayout';
import { SALARY_STATUSES, SalaryStatusBadge, StaffAvatar, Workplace, useCalendarFormat, useStaffNames } from '@/Components/StaffBadges';
import StatCard from '@/Components/StatCard';
import { useListQuery } from '@/hooks/use-list-query';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import axios from 'axios';
import { CircleCheckIcon, HourglassIcon, MinusCircleIcon, WalletIcon } from 'lucide-react';
import { AmountRange, ButtonsField, DateRange, FilterCard, FiguresHeading, MenuField, NothingFound, PAGE_SIZES, PeriodField, PropertyField, ReportDownload, ReportPages, SearchField, ToggleField, headingLine, inWords } from './Partials/ReportKit';

const NO_FILTERS = { period: '', workplace: '', view: '', min: '', max: '' };
const DEFAULTS = { search: '', role: [], status: [], method: [], sort: 'month', order: 'desc', perPage: PAGE_SIZES[0], ...NO_FILTERS };
const FACETS = ['role', 'status', 'method'];
const RELOADED = ['prepared', 'period', 'facets', 'totals', 'months', 'byWorkplace', 'methods', 'rows'];
const AMOUNTS = ['gross', 'unpaidLeave', 'deductions', 'additions', 'bonuses', 'net', 'paid', 'left'];

/**
 * The staff salaries report: each person's salary for each month (or added
 * up for each person), under what they come to altogether, then by month
 * and workplace, ending with how the salaries became what is left to pay.
 */
export default function Salaries({ company, ...props }) {
    const { t } = useTranslation();

    if (company === null) {
        return <ReportLayout title={t('reports.salaries.title')} description={t('reports.salaries.description')} icon={WalletIcon} company={null} />;
    }

    return <Report company={company} {...props} />;
}

function Report({ company, prepared, period, filters, workplaces, facets, totals, months, byWorkplace, methods, rows, downloadLimit }) {
    const { t, formatCurrency, formatDate, formatNumber } = useTranslation();
    const { full } = usePeriodLabel();
    const { formatMonth } = useCalendarFormat();
    const { roleName, workplaceName } = useStaffNames();
    const amount = useAmountFormat();
    const list = useListQuery({ routeName: 'reports.salaries', filters, defaults: DEFAULTS, facetKeys: FACETS, only: RELOADED, resetTo: NO_FILTERS });
    const { query, search, visit, reset, isLoading } = list;

    const title = t('reports.salaries.title');
    const currency = company.currency;
    const amountsIn = t('reports.common.amountsIn', { currency });
    const total = t('reports.common.total');
    const preparedLine = t('reports.common.prepared', { date: formatDate(prepared.date), time: prepared.time, name: prepared.by });
    const isFiltered = search !== '' || FACETS.some((key) => query[key].length > 0) || Object.keys(NO_FILTERS).some((key) => key !== 'view' && query[key] !== '');
    const isPeople = filters.view === 'people';
    const header = (id) => t(`reports.salaries.columns.${id}`);
    const methodName = (method) => t(`staff.paymentMethods.${method}`);
    const statusName = (status) => t(`staff.payroll.statuses.${status}`);
    const unpaidSalaries = totals.salaries - totals.settled;

    const places = workplaces.map((workplace) => ({ id: workplace.value, name: workplace.label ?? t('staff.levels.head_office') }));
    const roles = facets.role.map((role) => ({ value: role.value, label: roleName(role), count: role.count }));
    const applied = inWords([
        [t('reports.salaries.filters.workplace'), places.find((place) => place.id === filters.workplace)?.name ?? t('reports.salaries.filters.anyWorkplace')],
        [t('reports.salaries.filters.role'), roles.filter((role) => filters.role.includes(role.value)).map((role) => role.label).join(', ')],
        [t('reports.salaries.filters.status'), filters.status.map(statusName).join(', ')],
        [t('reports.salaries.filters.method'), filters.method.map(methodName).join(', ')],
        [t('reports.salaries.filters.min'), filters.min && amount(Number(filters.min))],
        [t('reports.salaries.filters.max'), filters.max && amount(Number(filters.max))],
        [t('reports.payments.filters.search'), filters.search],
    ]);

    const money = (id, className) => ({ id, header: header(id), align: 'end', cell: (row) => <Amount value={row[id]} className={className} /> });
    // What is taken off or added shows only when there is any.
    const amounts = [money('gross'), ...['unpaidLeave', 'deductions', 'additions', 'bonuses'].filter((id) => totals[id] !== 0).map((id) => money(id)), money('net', 'font-semibold'), money('paid', 'text-success'), money('left', 'font-semibold text-warning')];
    // The list has room for one column of what was taken off; the others split it.
    const listAmounts = amounts.flatMap((column) =>
        column.id === 'deductions' || (column.id === 'unpaidLeave' && totals.deductions === 0)
            ? [{ ...column, id: 'takenOff', header: t('reports.salaries.stats.deductions'), cell: (row) => <Amount value={row.unpaidLeave + row.deductions} /> }]
            : column.id === 'unpaidLeave'
              ? []
              : [column],
    );
    const person = {
        id: 'person',
        header: header('person'),
        cell: ({ staff }) => (
            <div className="flex min-w-0 items-center gap-3">
                <StaffAvatar name={staff.name} className="hidden 2xl:flex print:hidden" />
                <div className="flex min-w-0 flex-col">
                    <Link href={route('staff.show', staff.id)} dir="auto" className="max-w-44 truncate font-medium underline-offset-4 hover:text-brand-ink hover:underline 2xl:max-w-56">
                        {staff.name}
                    </Link>
                    <span className="max-w-44 truncate text-xs text-muted-foreground 2xl:max-w-60">{[staff.number, staff.role && roleName(staff.role)].filter(Boolean).join(' · ')}</span>
                </div>
            </div>
        ),
    };
    const workplace = { id: 'workplace', header: header('workplace'), cell: ({ staff }) => <Workplace workplace={staff.workplace} link className="max-w-36 2xl:max-w-44" /> };
    const columns = isPeople
        ? [person, workplace, { id: 'months', header: header('months'), align: 'end', cell: (row) => <span className="tabular-nums">{formatNumber(row.salaries)}</span> }, ...listAmounts]
        : [
              person,
              workplace,
              { id: 'month', header: header('month'), cell: (row) => <span className="whitespace-nowrap">{formatMonth(row.month)}</span> },
              ...listAmounts,
              {
                  id: 'status',
                  header: header('status'),
                  cell: (row) => (
                      <div className="flex flex-col items-start gap-1">
                          <SalaryStatusBadge status={row.status} />
                          {row.paidOn && (
                              <span title={row.method ? methodName(row.method) : undefined} className="text-xs whitespace-nowrap text-muted-foreground">
                                  {formatDate(row.paidOn)}
                              </span>
                          )}
                      </div>
                  ),
              },
          ];
    const totalAmounts = Object.fromEntries(AMOUNTS.map((id) => [id, amount(totals[id])]));
    const listTotals = { person: total, months: formatNumber(totals.salaries), month: t('reports.salaries.salaries', { count: totals.salaries }), ...totalAmounts, takenOff: amount(totals.unpaidLeave + totals.deductions) };

    const monthColumns = [
        { id: 'month', header: header('month'), cell: (row) => <span className="font-medium whitespace-nowrap">{formatMonth(row.month)}</span> },
        { id: 'people', header: header('people'), align: 'end', cell: (row) => <span className="tabular-nums">{formatNumber(row.salaries)}</span> },
        ...amounts,
    ];
    const placeColumns = [
        { id: 'workplace', header: header('workplace'), cell: (row) => <Workplace workplace={row} link className="font-medium" /> },
        { id: 'people', header: header('people'), align: 'end', cell: (row) => <span className="tabular-nums">{formatNumber(row.people)}</span> },
        money('gross'),
        money('net', 'font-semibold'),
        money('paid', 'text-success'),
        money('left', 'font-semibold text-warning'),
    ];

    const calculation = [
        { key: 'gross', value: totals.gross },
        { key: 'unpaidLeave', value: 0 - totals.unpaidLeave },
        { key: 'deductions', value: 0 - totals.deductions },
        { key: 'additions', value: totals.additions },
        ...(totals.bonuses !== 0 ? [{ key: 'bonuses', value: totals.bonuses }] : []),
        { key: 'net', value: totals.net, isTotal: true },
        ...methods.map(({ method, amount: paid }) => ({ key: `paid-${method}`, method, label: t('reports.salaries.calculation.paidBy', { method: methodName(method) }), value: paid })),
        { key: 'paid', value: totals.paid, isTotal: true },
    ].map((line) => ({ ...line, label: line.label ?? t(`reports.salaries.calculation.${line.key}`) }));
    const calculationColumns = [
        { id: 'item', header: header('item'), cell: (row) => <span className={cn(row.isTotal && 'font-semibold')}>{row.label}</span> },
        { id: 'amount', header: header('amount'), align: 'end', cell: (row) => <Amount value={row.value} className={cn(row.isTotal && 'font-semibold')} /> },
    ];

    const load = async () => {
        const { data } = await axios.get(route('reports.salaries.download'), { params: route().params });
        const sums = (row) => AMOUNTS.map((id) => row[id]);
        const extras = ['unpaidLeave', 'deductions', 'additions', 'bonuses'];
        const hasExtras = extras.some((id) => totals[id] !== 0);
        const who = ({ staff }) => [staff.name, staff.number, staff.role ? roleName(staff.role) : '', workplaceName(staff.workplace)];
        const whoColumns = [
            { header: header('person'), width: 16 },
            { header: header('staffNumber'), width: hasExtras ? 0 : 13 },
            { header: header('role'), width: hasExtras ? 0 : 13 },
            { header: header('workplace'), width: 13 },
        ];
        const moneyColumns = AMOUNTS.map((id) => ({ header: header(id), width: !extras.includes(id) ? 9.5 : hasExtras ? 8 : 0, type: 'amount' }));
        const salaries = {
            name: t('reports.salaries.views.salaries'),
            columns: [...whoColumns, { header: header('month'), width: 13.5 }, ...moneyColumns, { header: header('status'), width: 8 }, { header: header('paidOn'), width: 0, type: 'date' }, { header: header('method'), width: 0 }],
            rows: data.rows.map((row) => [...who(row), formatMonth(row.month), ...sums(row), statusName(row.status), row.paidOn, row.method ? methodName(row.method) : '']),
            totals: [total, '', '', '', '', ...sums(totals), '', null, ''],
        };
        const people = {
            name: t('reports.salaries.views.people'),
            columns: [...whoColumns, { header: header('months'), width: 5, type: 'count' }, ...moneyColumns],
            rows: data.people.map((row) => [...who(row), row.salaries, ...sums(row)]),
            totals: [total, '', '', '', totals.salaries, ...sums(totals)],
        };
        const groups = (name, first, rowsOf) => ({ name, columns: [{ header: first }, { header: header('people'), type: 'count' }, ...moneyColumns], rows: rowsOf, totals: [total, totals.people, ...sums(totals)] });
        const moneyAt = 5 + AMOUNTS.indexOf('net');
        const line = (label, value) => {
            const cells = [label];

            cells[moneyAt] = value;

            return Array.from(cells, (cell) => cell ?? null);
        };

        return [
            ...(isPeople ? [people, salaries] : [salaries, people]),
            ...(months.length > 1 ? [groups(t('reports.salaries.sections.months'), header('month'), months.map((row) => [formatMonth(row.month), row.salaries, ...sums(row)]))] : []),
            {
                name: t('reports.salaries.sections.workplaces'),
                columns: [{ header: header('workplace') }, { header: header('people'), type: 'count' }, ...['gross', 'net', 'paid', 'left'].map((id) => ({ header: header(id), type: 'amount' }))],
                rows: byWorkplace.map((row) => [workplaceName(row), row.people, row.gross, row.net, row.paid, row.left]),
                totals: [total, totals.people, totals.gross, totals.net, totals.paid, totals.left],
            },
            {
                name: t('reports.kit.finalCalculation'),
                columns: [{ header: header('item') }, { header: header('amount'), type: 'amount' }],
                rows: calculation.map((row) => [row.label, row.value]),
                totals: [t('reports.salaries.calculation.left'), totals.left],
                inPdf: [headingLine(t('reports.kit.finalCalculation')), ...calculation.map((row) => line(row.method ? methodName(row.method) : row.label, row.value)), line(t('reports.salaries.calculation.left'), totals.left)],
            },
        ];
    };

    return (
        <ReportLayout
            title={title}
            description={t('reports.salaries.description')}
            icon={WalletIcon}
            routeName="reports.salaries"
            company={company}
            prepared={prepared}
            period={period}
            actions={
                <ReportDownload
                    fileName={`staff-salaries-${period.from ? `${period.from}_${period.to}` : 'all-time'}`}
                    title={title}
                    company={company}
                    covers={full(period)}
                    preparedLine={preparedLine}
                    notes={[applied, amountsIn]}
                    figures={['net', 'paid', 'left', 'deductions'].map((key) => ({
                        label: t(`reports.salaries.stats.${key}`),
                        value: formatCurrency(key === 'deductions' ? totals.unpaidLeave + totals.deductions : totals[key], currency),
                    }))}
                    rowCount={isPeople ? totals.people : totals.salaries}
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
                                label={t('reports.salaries.filters.status')}
                                options={facets.status.map((option) => ({ ...option, label: statusName(option.value), icon: SALARY_STATUSES[option.value]?.icon }))}
                                selected={query.status}
                                onChange={(status) => visit({ status })}
                            />
                            <ButtonsField
                                label={t('reports.salaries.filters.method')}
                                options={facets.method.map((option) => ({ ...option, label: methodName(option.value), icon: METHOD_ICONS[option.value] }))}
                                selected={query.method}
                                onChange={(method) => visit({ method })}
                            />
                            <ToggleField
                                label={t('reports.salaries.views.label')}
                                options={[
                                    { value: 'salaries', label: t('reports.salaries.views.salaries') },
                                    { value: 'people', label: t('reports.salaries.views.people') },
                                ]}
                                value={query.view || 'salaries'}
                                onChange={(value) => visit({ view: value === 'people' ? value : '' })}
                            />
                        </>
                    }
                >
                    <PeriodField period={period} onChange={(value) => visit({ period: value })} />
                    <DateRange period={period} onChange={(value) => visit({ period: value })} />
                    <PropertyField
                        properties={places}
                        chosen={query.workplace}
                        onChange={(value) => visit({ workplace: value })}
                        labels={{
                            label: t('reports.salaries.filters.workplace'),
                            all: t('reports.salaries.filters.anyWorkplace'),
                            search: t('reports.salaries.filters.searchWorkplace'),
                            empty: t('reports.salaries.filters.noWorkplace'),
                        }}
                    />
                    <AmountRange min={query.min} max={query.max} onChange={visit} minLabel={t('reports.salaries.filters.min')} maxLabel={t('reports.salaries.filters.max')} />
                    <MenuField label={t('reports.salaries.filters.role')} anyLabel={t('reports.salaries.filters.anyRole')} options={roles} selected={query.role} onChange={(role) => visit({ role })} />
                    <SearchField id="salaries-report-search" list={list} placeholder={t('reports.salaries.filters.searchPlaceholder')} />
                </FilterCard>
            }
        >
            <p className="hidden text-sm print:block">{applied}</p>

            <div aria-busy={isLoading} className={cn('flex flex-col gap-6 transition-opacity lg:gap-8', isLoading && 'opacity-60')}>
                {totals.salaries > 0 && (
                    <section aria-labelledby="salaries-summary" className="flex flex-col gap-4">
                        <FiguresHeading id="salaries-summary" title={t('reports.kit.overallSummary')} covers={full(period)} preparedLine={preparedLine} />
                        <div className="grid gap-3 min-[430px]:grid-cols-2 sm:gap-4 xl:grid-cols-4 print:grid-cols-4">
                            <StatCard
                                icon={WalletIcon}
                                label={t('reports.salaries.stats.net')}
                                value={formatCurrency(totals.net, currency)}
                                detail={t('reports.salaries.stats.netDetail', { salaries: t('reports.salaries.salaries', { count: totals.salaries }), people: t('reports.salaries.people', { count: totals.people }) })}
                            />
                            <StatCard
                                icon={CircleCheckIcon}
                                tone="success"
                                label={t('reports.salaries.stats.paid')}
                                value={formatCurrency(totals.paid, currency)}
                                detail={t('reports.salaries.stats.paidDetail', { settled: formatNumber(totals.settled), total: formatNumber(totals.salaries) })}
                            />
                            <StatCard
                                icon={HourglassIcon}
                                tone={unpaidSalaries > 0 ? 'warning' : 'success'}
                                label={t('reports.salaries.stats.left')}
                                value={formatCurrency(totals.left, currency)}
                                detail={unpaidSalaries === 0 ? t('reports.salaries.stats.leftNothing') : t('reports.salaries.stats.leftDetail', { count: unpaidSalaries })}
                            />
                            <StatCard
                                icon={MinusCircleIcon}
                                tone="violet"
                                label={t('reports.salaries.stats.deductions')}
                                value={formatCurrency(totals.unpaidLeave + totals.deductions, currency)}
                                detail={t('reports.salaries.stats.deductionsDetail', { leave: amount(totals.unpaidLeave), other: amount(totals.deductions) })}
                            />
                        </div>
                    </section>
                )}

                <ReportSection
                    title={t(`reports.salaries.views.${isPeople ? 'people' : 'salaries'}`)}
                    description={amountsIn}
                    flush={totals.salaries > 0}
                    action={
                        <SortMenu
                            options={(isPeople ? ['name', 'net', 'left'] : ['month', 'name', 'net', 'left']).map((value) => ({ value, label: t(`reports.salaries.sorts.${value}`) }))}
                            sort={query.sort}
                            direction={query.order}
                            onSortChange={(sort, order) => visit({ sort, order })}
                        />
                    }
                >
                    {totals.salaries > 0 ? (
                        <>
                            <DataTable columns={columns} rows={rows.data} rowKey="key" footer={<TotalsRow columns={columns} values={listTotals} />} />
                            <ReportPages paginator={rows} list={list} />
                        </>
                    ) : (
                        <NothingFound onReset={reset}>{t('reports.salaries.empty')}</NothingFound>
                    )}
                </ReportSection>

                {months.length > 1 && (
                    <ReportSection title={t('reports.salaries.sections.months')} description={amountsIn} flush>
                        <DataTable columns={monthColumns} rows={months} rowKey="month" footer={<TotalsRow columns={monthColumns} values={{ month: total, ...totalAmounts }} />} />
                    </ReportSection>
                )}

                {byWorkplace.length > 1 && (
                    <ReportSection title={t('reports.salaries.sections.workplaces')} description={amountsIn} flush>
                        <DataTable columns={placeColumns} rows={byWorkplace} rowKey="key" footer={<TotalsRow columns={placeColumns} values={{ workplace: total, people: formatNumber(totals.people), ...totalAmounts }} />} />
                    </ReportSection>
                )}

                {totals.salaries > 0 && (
                    <ReportSection title={t('reports.kit.finalCalculation')} description={amountsIn} flush>
                        <DataTable
                            columns={calculationColumns}
                            rows={calculation}
                            rowKey="key"
                            footer={<TotalsRow columns={calculationColumns} values={{ item: t('reports.salaries.calculation.left'), amount: amount(totals.left) }} />}
                        />
                    </ReportSection>
                )}
            </div>
        </ReportLayout>
    );
}
