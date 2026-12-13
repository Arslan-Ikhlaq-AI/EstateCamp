import FlashMessages from '@/Components/FlashMessages';
import { ToneBadge } from '@/Components/LeasingBadges';
import PageHeader from '@/Components/PageHeader';
import StatCard from '@/Components/StatCard';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { addMonths } from '@/hooks/use-leasing-format';
import { useCan } from '@/hooks/use-can';
import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, Link, router } from '@inertiajs/react';
import { Building2Icon, CheckCheckIcon, ChevronLeftIcon, ChevronRightIcon, CircleCheckIcon, GaugeIcon, HourglassIcon, PencilLineIcon, ZapIcon } from 'lucide-react';
import { MeterBillsSheet, useMeterBills } from '../Properties/Partials/UtilityMetersPanel';

const round = (amount) => Math.round(amount * 100) / 100;
const sum = (rows, amountOf) => round(rows.reduce((total, row) => total + amountOf(row), 0));

/**
 * The month's figures for some meter rows: how many bills there are of
 * each kind, how many are paid and for how much (in all and by kind), how
 * many are left and roughly what they will come to, going by each meter's
 * bill the month before, what the month before came to, and what is typed
 * in but not paid yet.
 */
function billFigures(rows, draftOf) {
    const paid = rows.filter((row) => row.bill);
    const open = rows.filter((row) => !row.bill);
    const ofKind = (list, kind) => list.filter((row) => row.meter.kind === kind);

    return {
        count: rows.length,
        electricity: ofKind(rows, 'electricity').length,
        water: ofKind(rows, 'water').length,
        paid: paid.length,
        paidAmount: sum(paid, (row) => row.bill.amount),
        paidElectricity: sum(ofKind(paid, 'electricity'), (row) => row.bill.amount),
        paidWater: sum(ofKind(paid, 'water'), (row) => row.bill.amount),
        toPay: open.length,
        estimate: sum(open, (row) => row.lastAmount ?? 0),
        canEstimate: open.some((row) => row.lastAmount !== null),
        lastMonth: sum(rows, (row) => row.lastAmount ?? 0),
        hasLastMonth: rows.some((row) => row.lastAmount !== null),
        entered: sum(open, (row) => Number(draftOf(row).amount) || 0),
    };
}

/**
 * One figure in a property's strip: what it is, the value, and a quiet
 * line under it.
 */
function Figure({ label, value, detail, className }) {
    return (
        <div className="flex min-w-0 flex-col gap-0.5 px-4 py-2.5 sm:px-5">
            <dt className="text-[0.6875rem] font-semibold tracking-wide text-muted-foreground uppercase">{label}</dt>
            <dd className={cn('truncate font-heading text-base font-bold tabular-nums', className)}>{value}</dd>
            {detail && <dd className="truncate text-xs text-muted-foreground">{detail}</dd>}
        </div>
    );
}

/**
 * One property's meters for the month: its name, how many are paid and
 * what they came to, a button that pays every row of it with an amount
 * typed in, then its rows.
 */
function PropertyBills({ property, currency, methods, bills, canPay }) {
    const { t, formatMoney, formatNumber } = useTranslation();
    const figures = billFigures(property.rows, bills.draftOf);
    const ready = bills.entered(property.rows);
    const busyKey = `property:${property.id}`;
    const isDone = figures.toPay === 0;

    return (
        <Card className="gap-0 overflow-hidden py-0">
            <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-cyan/10 text-brand-ink">
                    <Building2Icon className="size-4.5" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <h2 className="flex flex-wrap items-center gap-2 font-heading text-base font-bold tracking-tight">
                        <Link href={route('properties.payments', { property: property.id, tab: 'out' })} className="truncate underline-offset-4 hover:text-brand-ink hover:underline">
                            {property.name}
                        </Link>
                        {property.code && (
                            <Badge variant="outline" className="font-mono">
                                {property.code}
                            </Badge>
                        )}
                    </h2>
                    <p className={cn('text-[0.8125rem] font-medium', isDone ? 'text-success' : 'text-gold-ink')}>
                        {isDone ? t('utilityBills.allPaid') : t('utilityBills.paidOf', { count: formatNumber(figures.paid), total: formatNumber(figures.count) })}
                    </p>
                </div>
                {canPay && !isDone && (
                    <Button type="button" variant="outline" size="sm" disabled={ready.length === 0 || Boolean(bills.busy)} onClick={() => bills.pay(property.rows, busyKey)}>
                        {bills.busy === busyKey ? <Spinner data-icon="inline-start" /> : <CheckCheckIcon data-icon="inline-start" className="text-success" />}
                        {t('utilityBills.payProperty', { count: ready.length })}
                    </Button>
                )}
            </div>
            <dl className="grid grid-cols-2 divide-x divide-y border-t bg-muted/40 sm:grid-cols-4 sm:divide-y-0 rtl:divide-x-reverse">
                <Figure
                    label={t('utilityBills.figures.bills')}
                    value={formatNumber(figures.count)}
                    detail={t('utilityBills.figures.kinds', { electricity: formatNumber(figures.electricity), water: formatNumber(figures.water) })}
                />
                <Figure
                    label={t('utilityBills.figures.paid')}
                    value={formatMoney(figures.paidAmount, currency)}
                    detail={t('utilityBills.paidOf', { count: formatNumber(figures.paid), total: formatNumber(figures.count) })}
                    className={figures.paid > 0 && 'text-success'}
                />
                <Figure
                    label={t('utilityBills.figures.toPay')}
                    value={t('utilityBills.figures.billsCount', { count: figures.toPay })}
                    detail={figures.toPay > 0 && figures.canEstimate ? t('utilityBills.figures.about', { amount: formatMoney(figures.estimate, currency) }) : null}
                    className={figures.toPay > 0 ? 'text-gold-ink' : 'text-success'}
                />
                <Figure
                    label={t('utilityBills.figures.lastMonth')}
                    value={figures.hasLastMonth ? formatMoney(figures.lastMonth, currency) : '—'}
                    detail={figures.entered > 0 ? t('utilityBills.figures.entered', { amount: formatMoney(figures.entered, currency) }) : null}
                />
            </dl>
            <MeterBillsSheet rows={property.rows} currency={currency} methods={methods} bills={bills} />
        </Card>
    );
}

/**
 * Electricity and water bills for one month, every property with meters
 * one under the other. Each meter is a row: type the amount (and the
 * reading, and how it was paid) and tick it, or tick a whole property at
 * once, or press Pay all entered at the top to pay every row with an
 * amount, at every property. A paid bill is an expense of its property,
 * so it comes off that property's profit and the company's. Properties
 * without meters are listed at the end, to add them.
 */
export default function Index({ currency, month, currentMonth, today, properties, withoutMeters, summary, methods }) {
    const { t, locale, formatMoney, formatNumber } = useTranslation();
    const can = useCan();
    const canPay = can('utility_bills.pay');
    const bills = useMeterBills({ methods, today });
    const title = t('utilityBills.title');
    const monthName = new Intl.DateTimeFormat(LOCALES[locale].intl, { month: 'long', year: 'numeric' }).format(new Date(`${month}-01T00:00:00`));
    const allRows = properties.flatMap((property) => property.rows);
    const ready = bills.entered(allRows);
    const figures = billFigures(allRows, bills.draftOf);
    const paidUp = properties.filter((property) => property.rows.every((row) => row.bill)).length;
    const goTo = (next) => router.get(route('utility-bills.index'), next === currentMonth ? {} : { month: next }, { preserveScroll: true });

    return (
        <DashboardLayout>
            <Head title={`${title} · ${monthName}`} />

            <PageHeader
                breadcrumbs={[{ label: t('nav.payments') }, { label: title }]}
                title={title}
                description={t('utilityBills.description')}
                actions={
                    canPay &&
                    summary.toPay > 0 && (
                        <Button variant="brand" disabled={ready.length === 0 || Boolean(bills.busy)} onClick={() => bills.pay(allRows, 'all')}>
                            {bills.busy === 'all' ? <Spinner data-icon="inline-start" /> : <CheckCheckIcon data-icon="inline-start" />}
                            {t('utilityBills.payAll', { count: ready.length })}
                        </Button>
                    )
                }
            />

            <FlashMessages errorKeys={['bill', 'billing_month', 'paid_on', 'bills']} />

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="flex items-center gap-1.5">
                    <Button variant="outline" size="icon" aria-label={t('utilityBills.previousMonth')} onClick={() => goTo(addMonths(`${month}-01`, -1).slice(0, 7))}>
                        <ChevronLeftIcon className="rtl:-scale-x-100" />
                    </Button>
                    <Input
                        type="month"
                        aria-label={t('utilityBills.month')}
                        value={month}
                        max={currentMonth}
                        onChange={(event) => event.target.value && goTo(event.target.value)}
                        className="w-44 tabular-nums"
                    />
                    <Button
                        variant="outline"
                        size="icon"
                        aria-label={t('utilityBills.nextMonth')}
                        onClick={() => goTo(addMonths(`${month}-01`, 1).slice(0, 7))}
                        disabled={month >= currentMonth}
                    >
                        <ChevronRightIcon className="rtl:-scale-x-100" />
                    </Button>
                    <span className="ms-2 font-heading text-lg font-semibold">{monthName}</span>
                </div>
            </div>

            {properties.length > 0 && (
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <StatCard
                        icon={GaugeIcon}
                        label={t('utilityBills.stats.bills', { month: monthName })}
                        value={formatNumber(figures.count)}
                        detail={t('utilityBills.stats.billsDetail', {
                            electricity: formatNumber(figures.electricity),
                            water: formatNumber(figures.water),
                            count: properties.length,
                        })}
                    />
                    <StatCard
                        icon={CircleCheckIcon}
                        tone="success"
                        label={t('utilityBills.stats.paid')}
                        value={formatMoney(figures.paidAmount, currency)}
                        meter={figures.count > 0 ? (figures.paid / figures.count) * 100 : 0}
                        detail={t('utilityBills.stats.paidDetail', {
                            count: formatNumber(figures.paid),
                            total: formatNumber(figures.count),
                            electricity: formatMoney(figures.paidElectricity, currency),
                            water: formatMoney(figures.paidWater, currency),
                        })}
                    />
                    <StatCard
                        icon={HourglassIcon}
                        tone={figures.toPay > 0 ? 'gold' : 'success'}
                        label={t('utilityBills.stats.toPay')}
                        value={t('utilityBills.figures.billsCount', { count: figures.toPay })}
                        detail={
                            figures.toPay === 0
                                ? t('utilityBills.stats.nothingToPay')
                                : figures.canEstimate
                                  ? t('utilityBills.stats.estimate', { amount: formatMoney(figures.estimate, currency) })
                                  : t('utilityBills.stats.noEstimate')
                        }
                        badge={
                            figures.entered > 0 && (
                                <ToneBadge tone="primary" icon={PencilLineIcon}>
                                    {t('utilityBills.figures.entered', { amount: formatMoney(figures.entered, currency) })}
                                </ToneBadge>
                            )
                        }
                    />
                    <StatCard
                        icon={Building2Icon}
                        tone="violet"
                        label={t('utilityBills.stats.propertiesPaid')}
                        value={t('utilityBills.stats.propertiesValue', { count: formatNumber(paidUp), total: formatNumber(properties.length) })}
                        meter={(paidUp / properties.length) * 100}
                        detail={
                            figures.hasLastMonth
                                ? t('utilityBills.stats.lastMonth', { amount: formatMoney(figures.lastMonth, currency) })
                                : t('utilityBills.stats.noLastMonth')
                        }
                    />
                </div>
            )}

            {properties.length === 0 ? (
                <Empty className="border bg-card py-16 shadow-(--card-shadow)">
                    <EmptyHeader>
                        <EmptyMedia variant="icon">
                            <ZapIcon />
                        </EmptyMedia>
                        <EmptyTitle>{t('utilityBills.empty.title')}</EmptyTitle>
                        <EmptyDescription>{t('utilityBills.empty.description')}</EmptyDescription>
                    </EmptyHeader>
                </Empty>
            ) : (
                <div className="flex flex-col gap-5">
                    {properties.map((property) => (
                        <PropertyBills key={property.id} property={property} currency={currency} methods={methods} bills={bills} canPay={canPay} />
                    ))}
                </div>
            )}

            {withoutMeters.length > 0 && (
                <section className="flex flex-col gap-2.5 rounded-xl bg-muted/50 p-4 ring-1 ring-foreground/[0.06]">
                    <h2 className="flex items-center gap-2 text-sm font-bold">
                        <GaugeIcon className="size-4 text-muted-foreground" />
                        {t('utilityBills.withoutMeters', { count: withoutMeters.length })}
                    </h2>
                    <div className="flex flex-wrap gap-1.5">
                        {withoutMeters.map((property) =>
                            can('properties.edit') ? (
                                <Badge key={property.id} variant="outline" className="bg-surface" render={<Link href={`${route('properties.edit', property.id)}#step-meters`} />}>
                                    {property.name}
                                </Badge>
                            ) : (
                                <Badge key={property.id} variant="outline" className="bg-surface">
                                    {property.name}
                                </Badge>
                            ),
                        )}
                    </div>
                </section>
            )}
        </DashboardLayout>
    );
}
