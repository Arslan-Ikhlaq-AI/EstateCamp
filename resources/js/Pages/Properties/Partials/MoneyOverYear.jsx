import { SectionCard } from '@/Components/DetailCards';
import { MonthlyAreaChart } from '@/Components/ReportCharts';
import { useCan } from '@/hooks/use-can';
import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { ChartSplineIcon } from 'lucide-react';
import SectionLink from './SectionLink';
import { Kicker, StatementLine } from './Statement';

/**
 * Where the money comes from and goes, in the colours the payment pages
 * give each kind. The extra payments' kinds are only there for a company
 * that counts them as revenue.
 */
const INCOME = [
    { key: 'contract_rent', swatch: 'bg-(--cash-clients)' },
    { key: 'short_term', swatch: 'bg-(--cash-rentals)' },
    { key: 'property_income', swatch: 'bg-(--cash-other)' },
    { key: 'extra_payments', swatch: 'bg-(--cash-deposit)' },
];
const EXPENSES = [
    { key: 'landlord', swatch: 'bg-(--cash-landlords)' },
    { key: 'contracts', swatch: 'bg-(--cash-contracts)' },
    { key: 'bills', swatch: 'bg-(--cash-maintenance)' },
    { key: 'utilities', swatch: 'bg-(--cash-utilities)' },
    { key: 'others', swatch: 'bg-(--cash-other)' },
    { key: 'extra_paid_out', swatch: 'bg-(--cash-extra-out)' },
];

/**
 * The property's money over the last twelve months: money in and out
 * month by month, beside where it came from and went (only what was
 * paid), and the profit or loss it leaves.
 */
export default function MoneyOverYear({ property, money, currency }) {
    const { t, locale, formatCurrency, formatMoney } = useTranslation();
    const can = useCan();
    const incomeKinds = INCOME.filter((kind) => money.income[kind.key] !== undefined);
    const income = incomeKinds.reduce((sum, kind) => sum + money.income[kind.key], 0);
    const expenses = EXPENSES.reduce((sum, kind) => sum + (money.expenses[kind.key] ?? 0), 0);
    const profit = income - expenses;
    const monthYear = new Intl.DateTimeFormat(LOCALES[locale].intl, { month: 'short', year: 'numeric' });
    const range = `${monthYear.format(new Date(`${money.from}T00:00:00`))} – ${monthYear.format(new Date(`${money.to}T00:00:00`))}`;
    const paidOut = EXPENSES.filter((kind) => (money.expenses[kind.key] ?? 0) > 0);

    return (
        <SectionCard
            icon={ChartSplineIcon}
            iconTone="green"
            title={t('propertyShow.money.title')}
            description={t('propertyShow.money.description', { range })}
            action={can('property_payments.view') && <SectionLink href={route('properties.payments', property.id)}>{t('properties.actions.payments')}</SectionLink>}
            contentClassName="@container"
        >
            <div className="grid gap-8 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
                <MonthlyAreaChart
                    data={money.months}
                    series={[
                        { key: 'income', label: t('propertyShow.money.income'), color: 'var(--cash-in)', total: formatCurrency(income, currency) },
                        { key: 'expenses', label: t('propertyShow.money.expenses'), color: 'var(--cash-out)', total: formatCurrency(expenses, currency) },
                    ]}
                    valueFormatter={(value) => formatMoney(value, currency)}
                    className="h-64"
                />

                <div className="grid min-w-0 content-start gap-x-8 gap-y-5 @xl:grid-cols-2 @4xl:grid-cols-1">
                    <section aria-labelledby="money-income" className="flex flex-col">
                        <Kicker className="mb-1">
                            <span id="money-income">{t('propertyShow.money.income')}</span>
                        </Kicker>
                        <dl className="flex flex-col divide-y divide-border/70">
                            {incomeKinds.map((kind) => (
                                <StatementLine key={kind.key} label={t(`analyze.sources.${kind.key}`)} value={formatCurrency(money.income[kind.key], currency)} swatch={kind.swatch} />
                            ))}
                        </dl>
                    </section>
                    <section aria-labelledby="money-expenses" className="flex flex-col">
                        <Kicker className="mb-1">
                            <span id="money-expenses">{t('propertyShow.money.expenses')}</span>
                        </Kicker>
                        {paidOut.length === 0 ? (
                            <p className="py-2.5 text-sm text-muted-foreground">{t('analyze.spending.none')}</p>
                        ) : (
                            <dl className="flex flex-col divide-y divide-border/70">
                                {paidOut.map((kind) => (
                                    <StatementLine
                                        key={kind.key}
                                        label={t(`analyze.spending.${kind.key}`)}
                                        value={formatCurrency(money.expenses[kind.key], currency)}
                                        swatch={kind.swatch}
                                    />
                                ))}
                            </dl>
                        )}
                    </section>
                    <dl
                        className={cn(
                            'col-span-full flex items-baseline justify-between gap-4 rounded-xl px-4 py-3 ring-1',
                            profit >= 0 ? 'bg-success/[0.07] ring-success/20' : 'bg-destructive/[0.06] ring-destructive/20',
                        )}
                    >
                        <dt className="text-sm font-semibold">{t(profit >= 0 ? 'propertyShow.money.profit' : 'propertyShow.money.loss')}</dt>
                        <dd className={cn('font-heading text-lg font-extrabold tracking-tight tabular-nums', profit >= 0 ? 'text-success' : 'text-destructive')}>
                            {formatCurrency(Math.abs(profit), currency)}
                        </dd>
                    </dl>
                </div>
            </div>
        </SectionCard>
    );
}
