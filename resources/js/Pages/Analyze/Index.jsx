import ChangeBadge from '@/Components/ChangeBadge';
import KpiCard from '@/Components/KpiCard';
import PageHeader from '@/Components/PageHeader';
import { usePeriodLabel } from '@/Components/PeriodFilter';
import PropertyFilter from '@/Components/PropertyFilter';
import { ListEmpty, NoCompany } from '@/Components/RecordList';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuLabel,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { todayIso } from '@/hooks/use-leasing-format';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, Link, router } from '@inertiajs/react';
import { Building2Icon, ChartNoAxesCombinedIcon, ChevronDownIcon, CoinsIcon, InfoIcon, PlusIcon, ReceiptIcon, ScaleIcon, TrophyIcon } from 'lucide-react';
import { useState } from 'react';
import DateRangeFilter from './Partials/DateRangeFilter';
import MoneyFlow from './Partials/MoneyFlow';
import PortfolioCharts from './Partials/PortfolioCharts';
import ProfitChart from './Partials/ProfitChart';
import PropertyRanking from './Partials/PropertyRanking';
import RevenueColumns from './Partials/RevenueColumns';
import StandardByMonth from './Partials/StandardByMonth';
import { PageFiltersProvider } from './Partials/chartFilters';

/** A slim white track, as the period's, for the filters beside it. */
const TRACK = 'h-10 rounded-xl bg-card shadow-[0_1px_2px_rgb(15_23_42/0.05)] ring-1 ring-slate-200 dark:bg-muted/60 dark:ring-white/10';

/** The kind of property the page covers, all of them by default. */
function TypePicker({ type, propertyTypes, onChange }) {
    const { t, formatNumber } = useTranslation();
    const chosen = propertyTypes.find((option) => option.value === type);

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                aria-label={t('analyze.filters.type')}
                render={
                    <Button
                        variant="ghost"
                        className={cn(TRACK, 'gap-2 px-3 text-[0.875rem] text-heading hover:bg-slate-50 hover:text-heading data-popup-open:bg-blue-50 dark:text-foreground dark:hover:bg-white/5')}
                    />
                }
            >
                <Building2Icon data-icon="inline-start" className="text-brand-royal dark:text-brand-cyan" />
                {chosen?.label ?? t('analyze.filters.allTypes')}
                <ChevronDownIcon data-icon="inline-end" className="text-muted-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuGroup>
                    <DropdownMenuLabel>{t('analyze.filters.type')}</DropdownMenuLabel>
                    <DropdownMenuRadioGroup value={type ?? 'all'} onValueChange={(value) => onChange({ type: value === 'all' ? undefined : value })}>
                        <DropdownMenuRadioItem value="all">{t('analyze.filters.allTypes')}</DropdownMenuRadioItem>
                        {propertyTypes.map((option) => (
                            <DropdownMenuRadioItem key={option.value} value={option.value}>
                                <span className="flex-1">{option.label}</span>
                                <span className="text-xs text-muted-foreground tabular-nums">{formatNumber(option.count)}</span>
                            </DropdownMenuRadioItem>
                        ))}
                    </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/**
 * The filters over the whole page, beside its title: the dates, then the
 * property, which every chart starts from, then the kind of property and
 * how the timeline groups its days.
 */
function Filters({ period, property, properties, type, propertyTypes, by, buckets, onChange, onPropertyChange }) {
    const { t } = useTranslation();

    return (
        <>
            <DateRangeFilter period={period} onChange={(value) => onChange({ period: value === period.default ? undefined : value, by: undefined })} />
            <div className="w-full sm:w-auto sm:[&_[data-slot=input-group]]:w-44 2xl:[&_[data-slot=input-group]]:w-64">
                <PropertyFilter properties={properties} chosen={property} onChange={onPropertyChange} />
            </div>
            {propertyTypes.length > 1 && <TypePicker type={type} propertyTypes={propertyTypes} onChange={({ type }) => onChange({ type, property: undefined })} />}

            {buckets.length > 1 && (
                <ToggleGroup
                    spacing={1}
                    value={[by]}
                    onValueChange={([value]) => value && onChange({ by: value })}
                    aria-label={t('analyze.filters.groupBy')}
                    className={cn(TRACK, 'p-1')}
                >
                    {buckets.map((bucket) => (
                        <ToggleGroupItem
                            key={bucket}
                            value={bucket}
                            className="h-8 rounded-lg px-3 text-[0.8125rem] font-semibold text-slate-600 aria-pressed:bg-brand-royal aria-pressed:text-white aria-pressed:hover:bg-brand-royal aria-pressed:hover:text-white dark:text-muted-foreground dark:aria-pressed:bg-brand-blue dark:aria-pressed:text-white"
                        >
                            {t(`analyze.filters.${bucket}`)}
                        </ToggleGroupItem>
                    ))}
                </ToggleGroup>
            )}
        </>
    );
}

/** The fourth headline figure: the property that earns the most, or where the one chosen comes among them. */
function TopCard({ properties, chosen, totals, currency }) {
    const { t, formatCurrency, formatNumber, formatPercent } = useTranslation();
    const shareOf = (property) => `${formatCurrency(property.revenue, currency)} · ${t('analyze.stats.topShare', { percent: formatPercent((property.revenue / totals.revenue) * 100) })}`;

    if (chosen) {
        return (
            <KpiCard
                compact
                icon={TrophyIcon}
                tone="violet"
                label={t('analyze.stats.place')}
                value={chosen.revenue > 0 ? t('analyze.stats.placeOf', { place: formatNumber(properties.indexOf(chosen) + 1), total: formatNumber(properties.length) }) : '—'}
                detail={chosen.revenue > 0 ? shareOf(chosen) : t('analyze.stats.noTop')}
                href={route('properties.show', chosen.id)}
            />
        );
    }

    const top = properties[0]?.revenue > 0 ? properties[0] : null;

    return (
        <KpiCard
            compact
            icon={TrophyIcon}
            tone="violet"
            label={t('analyze.stats.top')}
            value={
                top ? (
                    <span dir="auto" className="block truncate rtl:text-right">
                        {top.name}
                    </span>
                ) : (
                    '—'
                )
            }
            detail={top ? shareOf(top) : t('analyze.stats.noTop')}
            href={top ? route('properties.show', top.id) : undefined}
        />
    );
}

export default function Index({ company, type, propertyTypes, property, standard, charts, ...money }) {
    const { t, formatCurrency, formatDate, formatPercent } = useTranslation();
    const can = useCan();
    const { full, range } = usePeriodLabel();
    const [isLoading, setIsLoading] = useState(false);
    const title = t('analyze.title');

    if (company === null) {
        return (
            <DashboardLayout>
                <Head title={title} />
                <PageHeader breadcrumbs={[{ label: title }]} title={title} description={t('analyze.description')} />
                <NoCompany icon={ChartNoAxesCombinedIcon} />
            </DashboardLayout>
        );
    }

    const { period, through, isToDate, previousPeriod, by, buckets, totals, properties } = money;
    const currency = company.currency;
    // What the charts show until one is given dates or a property of its own.
    const shared = { ...money, standard, charts };
    const previousLabel = previousPeriod ? range(previousPeriod) : null;
    const chosen = properties.find(({ id }) => id === property);
    const figures = chosen ?? totals;
    const earning = properties.filter((property) => property.revenue > 0).length;
    const isAhead = period.from > todayIso();
    const compared = [previousLabel && t('analyze.comparedWith', { period: previousLabel }), isToDate && t('analyze.countedTo', { date: formatDate(through) })].filter(Boolean).join(' · ');

    const visit = (params) =>
        router.get(route('analyze'), { ...route().params, ...params }, {
            preserveScroll: true,
            preserveState: true,
            onStart: () => setIsLoading(true),
            onFinish: () => setIsLoading(false),
        });

    // Every property's figures are here already, so choosing one only notes it in the address.
    const showProperty = (id) =>
        router.replace({
            url: route('analyze', { ...route().params, property: id || undefined }),
            props: (props) => ({ ...props, property: id === '' ? null : Number(id) }),
            preserveScroll: true,
            preserveState: true,
        });

    return (
        <DashboardLayout>
            <Head title={`${title} · ${full(period)}`} />

            {/* Closer to the top on a short screen, so the chart still fits under the figures. */}
            <div className="lg:[@media(max-height:800px)]:-mt-5">
                <PageHeader
                    breadcrumbs={[{ label: title }]}
                    title={title}
                    description={compared ? <p className="text-[0.8125rem] leading-snug">{compared}</p> : t('analyze.description')}
                    actions={
                        <Filters
                            period={period}
                            property={String(property ?? '')}
                            properties={properties}
                            type={type}
                            propertyTypes={propertyTypes}
                            by={by}
                            buckets={buckets}
                            onChange={visit}
                            onPropertyChange={showProperty}
                        />
                    }
                    actionsClassName="sm:max-w-[72%]"
                />
            </div>

            {properties.length === 0 ? (
                <Card className="py-0">
                    <ListEmpty
                        icon={Building2Icon}
                        title={t('analyze.empty.title')}
                        description={t('analyze.empty.description')}
                        action={
                            can('properties.create') && (
                                <Button nativeButton={false} render={<Link href={route('properties.create')} />}>
                                    <PlusIcon data-icon="inline-start" />
                                    {t('properties.add')}
                                </Button>
                            )
                        }
                    />
                </Card>
            ) : (
                <PageFiltersProvider period={period} property={String(property ?? '')} type={type} properties={properties}>
                    <div aria-busy={isLoading} className={cn('flex flex-col gap-5 transition-opacity duration-200 lg:-mt-3 lg:gap-6', isLoading && 'opacity-60')}>
                        {isAhead && (
                            <p className="flex items-center gap-2 rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground">
                                <InfoIcon className="size-4 shrink-0 text-brand-ink" />
                                {t('analyze.future')}
                            </p>
                        )}

                        <section aria-label={t('analyze.stats.label')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                            <KpiCard
                                compact
                                icon={CoinsIcon}
                                tone="royal"
                                label={t('analyze.stats.revenue')}
                                value={formatCurrency(figures.revenue, currency)}
                                detail={chosen ? t('analyze.stats.revenueDetail') : t('analyze.stats.earning', { count: earning, total: properties.length })}
                                badge={<ChangeBadge current={figures.revenue} previous={figures.previous?.revenue} compact />}
                            />
                            <KpiCard
                                compact
                                icon={ReceiptIcon}
                                tone="amber"
                                label={t('analyze.stats.expenses')}
                                value={formatCurrency(figures.expenses, currency)}
                                detail={t('analyze.stats.expensesDetail')}
                                badge={<ChangeBadge current={figures.expenses} previous={figures.previous?.expenses} isGoodWhenUp={false} compact />}
                            />
                            <KpiCard
                                compact
                                icon={ScaleIcon}
                                tone={figures.net < 0 ? 'red' : 'emerald'}
                                label={t('analyze.stats.net')}
                                value={formatCurrency(figures.net, currency)}
                                detail={figures.net < 0 ? t('analyze.stats.loss') : figures.revenue > 0 ? t('analyze.stats.margin', { percent: formatPercent((figures.net / figures.revenue) * 100) }) : null}
                                badge={<ChangeBadge current={figures.net} previous={figures.previous?.net} compact />}
                            />
                            <TopCard properties={properties} chosen={chosen} totals={totals} currency={currency} />
                        </section>

                        <RevenueColumns shared={shared} currency={currency} />

                        <StandardByMonth shared={shared} currency={currency} />

                        <ProfitChart shared={shared} currency={currency} />

                        <MoneyFlow shared={shared} currency={currency} />

                        <PortfolioCharts shared={shared} currency={currency} />

                        <PropertyRanking shared={shared} currency={currency} />

                        <p className="max-w-4xl text-[0.8125rem] text-pretty text-muted-foreground">{t('analyze.notes')}</p>
                    </div>
                </PageFiltersProvider>
            )}
        </DashboardLayout>
    );
}
