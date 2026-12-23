import ActionDialog from '@/Components/ActionDialog';
import DataTable from '@/Components/DataTable';
import FlashMessages from '@/Components/FlashMessages';
import PageHeader from '@/Components/PageHeader';
import { NoCompany } from '@/Components/RecordList';
import { ATTENDANCE, SALARY_STATUSES, SalaryStatusBadge, StaffAvatar, useAbsences, useCalendarFormat, useStaffNames, Workplace } from '@/Components/StaffBadges';
import StatCard from '@/Components/StatCard';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Card, CardFooter } from '@/components/ui/card';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { TableCell, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { addMonths } from '@/hooks/use-leasing-format';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, Link, router } from '@inertiajs/react';
import {
    BanknoteIcon,
    CalculatorIcon,
    CalendarCheckIcon,
    ChevronDownIcon,
    ChevronLeftIcon,
    ChevronRightIcon,
    CircleAlertIcon,
    CircleCheckIcon,
    EyeIcon,
    GiftIcon,
    HandCoinsIcon,
    HourglassIcon,
    InfoIcon,
    ListIcon,
    MoreHorizontalIcon,
    ReceiptTextIcon,
    ReceiptIcon,
    SlidersHorizontalIcon,
    Undo2Icon,
    UserRoundMinusIcon,
} from 'lucide-react';
import { useState } from 'react';
import { AdjustDialog, PayDialog, PaymentsDialog } from './Partials/SalaryDialogs';

const FILTERS = ['all', 'pending', 'partial', 'paid'];

/**
 * A salary's status, which a staff admin changes from here: paid in full or
 * partly paid open the payment pop-up, unpaid removes what was paid.
 * Supervisors see the badge alone.
 */
function StatusMenu({ salary, canManage, onPay, onUnpay }) {
    const { t } = useTranslation();

    if (!canManage) {
        return <SalaryStatusBadge status={salary.status} />;
    }

    const choices = [
        { status: 'paid', disabled: salary.status === 'paid', onClick: () => onPay('full') },
        { status: 'partial', disabled: salary.status === 'paid', onClick: () => onPay('part') },
        { status: 'pending', disabled: salary.status === 'pending', onClick: onUnpay },
    ];

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                render={
                    <button
                        type="button"
                        aria-label={t('staff.payroll.actions.status', { name: salary.staff.name })}
                        className="-m-1 flex items-center gap-1 rounded-lg p-1 text-muted-foreground transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted"
                    />
                }
            >
                <SalaryStatusBadge status={salary.status} />
                <ChevronDownIcon className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
                <DropdownMenuGroup>
                    {choices.map(({ status, disabled, onClick }) => {
                        const Icon = SALARY_STATUSES[status].icon;

                        return (
                            <DropdownMenuItem key={status} disabled={disabled} onClick={onClick}>
                                <Icon />
                                {t(`staff.payroll.setStatus.${status}`)}
                            </DropdownMenuItem>
                        );
                    })}
                </DropdownMenuGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/**
 * The "more" menu of one salary: adjust it or record a payment while not
 * paid in full, give a bonus (even once it is paid), see its payments,
 * proofs and bonuses, mark it unpaid again, or open the person's profile.
 * Supervisors, who only see the payroll, get the payments and the profile.
 */
function SalaryActions({ salary, canManage, onAdjust, onPay, onBonus, onPayments, onUnpay }) {
    const { t } = useTranslation();
    const isPaid = salary.status === 'paid';
    const hasPayments = salary.payouts?.length > 0;

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                render={
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('staff.payroll.actions.menu', { name: salary.staff.name })}
                        className="text-muted-foreground hover:text-foreground data-popup-open:bg-muted data-popup-open:text-foreground"
                    />
                }
            >
                <MoreHorizontalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuGroup>
                    <DropdownMenuLabel className="truncate">{salary.staff.name}</DropdownMenuLabel>
                    {canManage && !isPaid && (
                        <>
                            <DropdownMenuItem onClick={onPay}>
                                <HandCoinsIcon />
                                {t('staff.payroll.actions.pay')}
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={onAdjust}>
                                <SlidersHorizontalIcon />
                                {t('staff.payroll.actions.adjust')}
                            </DropdownMenuItem>
                        </>
                    )}
                    {canManage && (
                        <DropdownMenuItem onClick={onBonus}>
                            <GiftIcon />
                            {t('staff.payroll.actions.bonus')}
                        </DropdownMenuItem>
                    )}
                    {hasPayments && (
                        <DropdownMenuItem onClick={onPayments}>
                            <ListIcon />
                            {t('staff.payroll.actions.payments')}
                        </DropdownMenuItem>
                    )}
                    {canManage && salary.status !== 'pending' && (
                        <DropdownMenuItem onClick={onUnpay}>
                            <Undo2Icon />
                            {t('staff.payroll.actions.unpay')}
                        </DropdownMenuItem>
                    )}
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem render={<Link href={route('staff.show', salary.staff.id)} />}>
                    <EyeIcon />
                    {t('staff.payroll.actions.profile')}
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/**
 * Staff employed in the month who have no salary due, so are not listed:
 * no salary set, or on unpaid leave or absent the whole month.
 */
/**
 * A row's month at a glance, under the row when opened: the days worked,
 * with each kind of day marked (a day not marked counts as worked), then
 * how the net pay was reached.
 */
function SalaryMonth({ salary, currency }) {
    const { t, formatMoney, formatNumber } = useTranslation();
    const count = (status) => salary.attendance?.[status] ?? 0;
    const marked = Object.keys(ATTENDANCE).reduce((sum, status) => sum + count(status), 0);
    const notMarked = Math.max(0, salary.payableDays - marked);
    const worked = Math.max(0, salary.payableDays - count('absent') - count('leave') - count('unpaid_leave') - count('day_off'));
    const days = [
        ...Object.keys(ATTENDANCE)
            .filter((status) => count(status) > 0)
            .map((status) => ({ key: status, count: count(status), label: t(`staff.attendance.statuses.${status}`), className: ATTENDANCE[status].cell })),
        ...(notMarked > 0 ? [{ key: 'unmarked', count: notMarked, label: t('staff.payroll.monthSummary.notMarked'), className: 'bg-background text-muted-foreground inset-ring inset-ring-border' }] : []),
    ];
    const steps = [
        { label: salary.earned < salary.grossSalary ? t('staff.payroll.monthSummary.earnedFor', { count: salary.payableDays }) : t('staff.payroll.columns.salary'), amount: salary.earned },
        salary.absenceDeduction > 0 && { sign: '−', label: t('staff.payroll.adjust.absences'), amount: salary.absenceDeduction, className: 'text-destructive' },
        salary.deductions > 0 && { sign: '−', label: t('staff.payroll.columns.deductions'), amount: salary.deductions, className: 'text-destructive' },
        salary.additions > 0 && { sign: '+', label: t('staff.payroll.columns.additions'), amount: salary.additions, className: 'text-success' },
        salary.bonuses > 0 && { sign: '+', label: t('staff.payroll.bonus.label'), amount: salary.bonuses, className: 'text-success' },
        { sign: '=', label: t('staff.payroll.columns.net'), amount: salary.netPay, className: 'font-semibold text-foreground' },
    ].filter(Boolean);

    return (
        <div className="flex flex-col gap-2 text-[0.8125rem]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <span className="inline-flex items-center gap-1.5 font-medium">
                    <CalendarCheckIcon className="size-4 text-muted-foreground" />
                    {t('staff.payroll.monthSummary.worked', { count: formatNumber(worked), total: formatNumber(salary.daysInMonth) })}
                </span>
                {days.map((day) => (
                    <span key={day.key} className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs', day.className)}>
                        <span className="font-semibold tabular-nums">{formatNumber(day.count)}</span>
                        {day.label}
                    </span>
                ))}
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-muted-foreground">
                {steps.map((step) => (
                    <span key={step.label} className="inline-flex items-baseline gap-1.5">
                        {step.sign && <span aria-hidden="true">{step.sign}</span>}
                        <span className={cn('text-foreground tabular-nums', step.className)}>{formatMoney(step.amount, currency)}</span>
                        <span className="text-xs">{step.label}</span>
                    </span>
                ))}
            </div>
        </div>
    );
}

function NothingDue({ people }) {
    const { t } = useTranslation();

    return (
        <div className="flex gap-3 rounded-xl bg-muted/50 px-4 py-3 text-[0.875rem] ring-1 ring-foreground/10">
            <UserRoundMinusIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <div className="flex min-w-0 flex-col gap-1">
                <span className="font-medium">{t('staff.payroll.nothingDue.title', { count: people.length })}</span>
                <span className="text-muted-foreground">
                    {people.map((person, index) => (
                        <span key={person.id}>
                            {index > 0 && ', '}
                            <Link href={route('staff.show', person.id)} dir="auto" className="font-medium text-foreground underline-offset-4 hover:text-brand-ink hover:underline">
                                {person.name}
                            </Link>
                        </span>
                    ))}
                    {'. '}
                    {t('staff.payroll.nothingDue.description')}
                </span>
            </div>
        </div>
    );
}

/**
 * Payroll: one month's salaries, worked out by itself from everyone's pay
 * and attendance, with what is paid and what is left. Each salary is paid
 * in full or in parts, each payment with its day, method and an optional
 * proof; or every salary at once.
 */
export default function Payroll({ company, month, currentMonth, dueMonth, salaries, summary, nothingDue, canPrepare, paymentMethods, canManage }) {
    const { t, formatMoney, formatCurrency, formatNumber, formatDate } = useTranslation();
    const { roleName } = useStaffNames();
    const { formatMonth } = useCalendarFormat();
    const absences = useAbsences();
    const [filter, setFilter] = useState('all');
    const [adjusting, setAdjusting] = useState(null);
    const [paying, setPaying] = useState(null);
    const [viewing, setViewing] = useState(null);
    const [undoing, setUndoing] = useState(null);
    const [busy, setBusy] = useState(false);
    const title = t('staff.payroll.title');
    const monthName = month ? formatMonth(month) : '';
    const currency = company?.currency;
    const shown = filter === 'all' ? (salaries ?? []) : (salaries ?? []).filter((salary) => salary.status === filter);

    const goTo = (next) => {
        setFilter('all');
        router.get(route('payroll.index'), next === dueMonth ? {} : { month: next }, { preserveScroll: true });
    };
    const request = (url, data = {}, onSuccess) => router.post(url, data, { preserveScroll: true, onStart: () => setBusy(true), onFinish: () => setBusy(false), onSuccess });
    const prepare = () => request(route('payroll.store'), { month });

    const columns = [
        {
            id: 'staff',
            header: t('staff.payroll.columns.staff'),
            cell: (salary) => (
                <div className="flex min-w-0 items-center gap-3">
                    <StaffAvatar name={salary.staff.name} />
                    <div className="flex min-w-0 flex-col">
                        <Link href={route('staff.show', salary.staff.id)} dir="auto" className="max-w-56 truncate font-medium underline-offset-4 hover:text-brand-ink hover:underline">
                            {salary.staff.name}
                        </Link>
                        <span dir="auto" className="max-w-56 truncate text-xs text-muted-foreground">
                            {roleName(salary.staff.role)}
                        </span>
                    </div>
                </div>
            ),
        },
        {
            id: 'salary',
            header: t('staff.payroll.columns.salary'),
            align: 'end',
            cell: (salary) => (
                <div className="flex flex-col items-end">
                    <span className="tabular-nums">{formatMoney(salary.grossSalary, currency)}</span>
                    <Workplace workplace={salary.staff.workplace} className="max-w-40 text-xs text-muted-foreground" />
                </div>
            ),
        },
        {
            id: 'days',
            header: t('staff.payroll.columns.days'),
            cell: (salary) => (
                <div className="flex flex-col text-sm tabular-nums">
                    <span>{t('staff.payroll.days', { payable: salary.payableDays, total: salary.daysInMonth })}</span>
                    <span className={(salary.attendance.unpaid_leave ?? 0) > 0 ? 'text-xs text-warning' : 'text-xs text-muted-foreground'}>
                        {absences(salary.attendance)}
                    </span>
                </div>
            ),
        },
        {
            id: 'deductions',
            header: t('staff.payroll.columns.deductions'),
            align: 'end',
            cell: (salary) => {
                const total = salary.absenceDeduction + salary.deductions;

                return total === 0 ? (
                    <span className="text-muted-foreground">—</span>
                ) : (
                    <div className="flex flex-col items-end">
                        <span className="text-destructive tabular-nums">−{formatMoney(total, currency)}</span>
                        {salary.absenceDeduction > 0 && salary.deductions > 0 && (
                            <span className="text-xs text-muted-foreground tabular-nums">
                                {t('staff.payroll.breakdown', { absence: formatMoney(salary.absenceDeduction, currency), other: formatMoney(salary.deductions, currency) })}
                            </span>
                        )}
                    </div>
                );
            },
        },
        {
            id: 'net',
            header: t('staff.payroll.columns.net'),
            align: 'end',
            cell: (salary) => (
                <div className="flex flex-col items-end">
                    <span className="font-semibold tabular-nums">{formatMoney(salary.netPay, currency)}</span>
                    {salary.additions > 0 && <span className="text-xs text-success tabular-nums">+{formatMoney(salary.additions, currency)}</span>}
                    {salary.bonuses > 0 && (
                        <span className="inline-flex items-center gap-1 text-xs text-gold-ink tabular-nums">
                            <GiftIcon className="size-3" />
                            {t('staff.payroll.bonus.inNet', { amount: formatMoney(salary.bonuses, currency) })}
                        </span>
                    )}
                    {salary.note && (
                        <span dir="auto" title={salary.note} className="max-w-40 truncate text-xs text-muted-foreground">
                            {salary.note}
                        </span>
                    )}
                </div>
            ),
        },
        {
            id: 'paid',
            header: t('staff.payroll.columns.paid'),
            align: 'end',
            cell: (salary) => (
                <div className="flex flex-col items-end">
                    {salary.amountPaid > 0 ? <span className="tabular-nums">{formatMoney(salary.amountPaid, currency)}</span> : <span className="text-muted-foreground">—</span>}
                    {salary.remaining > 0 && salary.amountPaid > 0 && (
                        <span className="text-xs text-warning tabular-nums">{t('staff.payroll.left', { amount: formatMoney(salary.remaining, currency) })}</span>
                    )}
                </div>
            ),
        },
        {
            id: 'status',
            header: t('staff.payroll.columns.status'),
            cell: (salary) => (
                <div className="flex flex-col items-start gap-0.5">
                    <StatusMenu
                        salary={salary}
                        canManage={canManage}
                        onPay={(mode) => setPaying({ salary, mode })}
                        onUnpay={() => setUndoing(salary)}
                    />
                    {salary.paidOn && (
                        <span title={salary.paymentMethod ? t(`staff.paymentMethods.${salary.paymentMethod}`) : undefined} className="text-xs text-muted-foreground tabular-nums">
                            {formatDate(salary.paidOn)}
                        </span>
                    )}
                </div>
            ),
        },
    ];

    const totalsRow = shown.length > 0 && filter === 'all' && (
        <TableRow className="bg-muted/40 font-semibold hover:bg-muted/40">
            <TableCell colSpan={4} className="ps-4 sm:ps-5 lg:ps-6">
                {t('staff.payroll.totals')}
            </TableCell>
            <TableCell className="text-end text-destructive tabular-nums">−{formatMoney(summary.deductions, currency)}</TableCell>
            <TableCell className="text-end tabular-nums">
                <span className="flex flex-col items-end">
                    {formatMoney(summary.net, currency)}
                    {summary.additions > 0 && <span className="text-xs font-normal text-success">+{formatMoney(summary.additions, currency)}</span>}
                    {summary.bonuses > 0 && <span className="text-xs font-normal text-gold-ink">{t('staff.payroll.bonus.inNet', { amount: formatMoney(summary.bonuses, currency) })}</span>}
                </span>
            </TableCell>
            <TableCell className="text-end tabular-nums">
                <span className="flex flex-col items-end">
                    {formatMoney(summary.paid.amount, currency)}
                    {summary.remaining.amount > 0 && (
                        <span className="text-xs font-normal text-warning">{t('staff.payroll.left', { amount: formatMoney(summary.remaining.amount, currency) })}</span>
                    )}
                </span>
            </TableCell>
            <TableCell colSpan={2} />
        </TableRow>
    );

    return (
        <DashboardLayout>
            <Head title={month ? `${title} · ${monthName}` : title} />

            <PageHeader
                breadcrumbs={[{ label: t('staff.title'), href: route('staff.index') }, { label: title }]}
                title={title}
                description={t('staff.payroll.description')}
                actions={
                    company &&
                    canManage &&
                    summary?.remaining.count > 0 && (
                        <Button onClick={() => setPaying('all')}>
                            <HandCoinsIcon data-icon="inline-start" />
                            {t('staff.payroll.payAll')}
                        </Button>
                    )
                }
            />

            <FlashMessages errorKeys={['month', 'salary']} />

            {company === null ? (
                <NoCompany icon={BanknoteIcon} />
            ) : (
                <>
                    <div className="flex items-center gap-1.5">
                        <Button variant="outline" size="icon" aria-label={t('staff.payroll.previousMonth')} onClick={() => goTo(addMonths(`${month}-01`, -1).slice(0, 7))}>
                            <ChevronLeftIcon className="rtl:-scale-x-100" />
                        </Button>
                        <Input
                            type="month"
                            aria-label={t('staff.payroll.month')}
                            value={month}
                            max={currentMonth}
                            onChange={(event) => event.target.value && goTo(event.target.value)}
                            className="w-44 tabular-nums"
                        />
                        <Button
                            variant="outline"
                            size="icon"
                            aria-label={t('staff.payroll.nextMonth')}
                            onClick={() => goTo(addMonths(`${month}-01`, 1).slice(0, 7))}
                            disabled={month >= currentMonth}
                        >
                            <ChevronRightIcon className="rtl:-scale-x-100" />
                        </Button>
                        <span className="ms-2 font-heading text-lg font-semibold">{monthName}</span>
                    </div>

                    {salaries.length === 0 ? (
                        <>
                            <Empty className="border bg-card py-16 shadow-(--card-shadow)">
                                <EmptyHeader>
                                    <EmptyMedia variant="icon">
                                        <CalculatorIcon />
                                    </EmptyMedia>
                                    <EmptyTitle>{t(canPrepare ? 'staff.payroll.before.title' : 'staff.payroll.empty.title', { month: monthName })}</EmptyTitle>
                                    <EmptyDescription>{t(canPrepare ? 'staff.payroll.before.description' : 'staff.payroll.empty.description')}</EmptyDescription>
                                </EmptyHeader>
                                {canManage && canPrepare && (
                                    <EmptyContent>
                                        <Button variant="brand" onClick={prepare} disabled={busy}>
                                            {busy ? <Spinner data-icon="inline-start" /> : <CalculatorIcon data-icon="inline-start" />}
                                            {t('staff.payroll.prepare', { month: monthName })}
                                        </Button>
                                    </EmptyContent>
                                )}
                            </Empty>
                            {nothingDue.length > 0 && <NothingDue people={nothingDue} />}
                        </>
                    ) : (
                        <>
                            <section aria-label={t('staff.payroll.stats.label')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                                <StatCard
                                    icon={ReceiptTextIcon}
                                    label={t('staff.payroll.stats.net')}
                                    value={formatCurrency(summary.net, currency)}
                                    detail={t('staff.payroll.stats.netDetail', { count: formatNumber(summary.count), earned: formatCurrency(summary.earned, currency) })}
                                />
                                <StatCard
                                    icon={CircleCheckIcon}
                                    tone="success"
                                    label={t('staff.payroll.stats.paid')}
                                    value={formatCurrency(summary.paid.amount, currency)}
                                    meter={summary.net > 0 ? (summary.paid.amount / summary.net) * 100 : 0}
                                    detail={t('staff.payroll.stats.paidSplit', { paid: formatNumber(summary.statuses.paid), partial: formatNumber(summary.statuses.partial) })}
                                />
                                <StatCard
                                    icon={HourglassIcon}
                                    tone={summary.remaining.count > 0 ? 'gold' : 'success'}
                                    label={t('staff.payroll.stats.pending')}
                                    value={formatCurrency(summary.remaining.amount, currency)}
                                    detail={
                                        summary.remaining.count > 0
                                            ? t('staff.payroll.stats.pendingDetail', { count: summary.remaining.count })
                                            : t('staff.payroll.stats.nothingPending')
                                    }
                                />
                                <StatCard
                                    icon={CircleAlertIcon}
                                    tone="warning"
                                    label={t('staff.payroll.stats.deductions')}
                                    value={formatCurrency(summary.deductions, currency)}
                                    detail={
                                        summary.bonuses > 0
                                            ? t('staff.payroll.stats.deductionsDetailBonuses', { additions: formatCurrency(summary.additions, currency), bonuses: formatCurrency(summary.bonuses, currency) })
                                            : t('staff.payroll.stats.deductionsDetail', { additions: formatCurrency(summary.additions, currency) })
                                    }
                                />
                            </section>

                            {nothingDue.length > 0 && <NothingDue people={nothingDue} />}

                            <Tabs value={filter} onValueChange={setFilter}>
                                <TabsList aria-label={t('staff.payroll.showing')} className="h-auto w-full max-w-full justify-start overflow-x-auto overflow-y-hidden p-1 sm:w-fit">
                                    {FILTERS.map((key) => {
                                        const Icon = key === 'all' ? ReceiptIcon : SALARY_STATUSES[key].icon;

                                        return (
                                            <TabsTrigger key={key} value={key} className="h-9 flex-none gap-2 px-3.5 text-[0.875rem] data-active:[&_svg]:text-brand-ink">
                                                <Icon data-icon="inline-start" />
                                                {key === 'all' ? t('staff.payroll.all') : t(`staff.payroll.statuses.${key}`)}
                                                <span className="rounded-full bg-foreground/[0.07] px-1.5 text-xs leading-5 font-semibold tabular-nums">
                                                    {formatNumber(key === 'all' ? summary.count : summary.statuses[key])}
                                                </span>
                                            </TabsTrigger>
                                        );
                                    })}
                                </TabsList>
                            </Tabs>

                            <Card className="gap-0 py-0">
                                {shown.length === 0 ? (
                                    <p className="px-4 py-8 text-center text-sm text-muted-foreground sm:px-5 lg:px-6">
                                        {t('staff.payroll.noneWithStatus', { status: t(`staff.payroll.statuses.${filter}`).toLowerCase() })}
                                    </p>
                                ) : (
                                    <DataTable
                                        columns={columns}
                                        rows={shown}
                                        footer={totalsRow}
                                        details={{
                                            render: (salary) => <SalaryMonth salary={salary} currency={currency} />,
                                            label: (salary) => t('staff.payroll.monthSummary.toggle', { name: salary.staff.name }),
                                        }}
                                        actions={(salary) => (
                                            <SalaryActions
                                                canManage={canManage}
                                                salary={salary}
                                                onAdjust={() => setAdjusting(salary)}
                                                onPay={() => setPaying({ salary, mode: 'full' })}
                                                onBonus={() => setPaying({ salary, mode: 'bonus' })}
                                                onPayments={() => setViewing(salary)}
                                                onUnpay={() => setUndoing(salary)}
                                            />
                                        )}
                                    />
                                )}
                                <CardFooter className="flex gap-2 border-t bg-transparent px-4 py-3 text-[0.8125rem] text-pretty text-muted-foreground sm:px-5 lg:px-6">
                                    <InfoIcon className="mt-0.5 size-4 shrink-0" />
                                    {t('staff.payroll.explain')}
                                </CardFooter>
                            </Card>
                        </>
                    )}
                </>
            )}

            {adjusting && <AdjustDialog key={adjusting.id} salary={adjusting} currency={currency} open onOpenChange={(open) => !open && setAdjusting(null)} />}

            {paying && (
                <PayDialog
                    key={paying === 'all' ? 'all' : `${paying.salary.id}-${paying.mode}`}
                    salary={paying === 'all' ? null : paying.salary}
                    mode={paying === 'all' ? 'full' : paying.mode}
                    month={month}
                    monthName={monthName}
                    remaining={summary.remaining}
                    currency={currency}
                    paymentMethods={paymentMethods}
                    open
                    onOpenChange={(open) => !open && setPaying(null)}
                />
            )}

            {viewing && (
                <PaymentsDialog
                    key={viewing.id}
                    salary={salaries.find((salary) => salary.id === viewing.id) ?? viewing}
                    currency={currency}
                    canManage={canManage}
                    open
                    onOpenChange={(open) => !open && setViewing(null)}
                />
            )}

            {undoing && (
                <ActionDialog
                    open
                    onOpenChange={(open) => !open && setUndoing(null)}
                    title={t('staff.payroll.unpay.title', { name: undoing.staff.name })}
                    description={t('staff.payroll.unpay.description', { count: undoing.payouts?.length ?? 0, amount: formatMoney(undoing.amountPaid, currency) })}
                    submitLabel={t('staff.payroll.unpay.submit')}
                    destructive
                    processing={busy}
                    onSubmit={() => request(route('payroll.unpay', undoing.id), {}, () => setUndoing(null))}
                />
            )}
        </DashboardLayout>
    );
}
