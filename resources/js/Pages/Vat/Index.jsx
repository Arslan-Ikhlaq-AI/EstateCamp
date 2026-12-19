import DataTable from '@/Components/DataTable';
import FlashMessages from '@/Components/FlashMessages';
import PageHeader from '@/Components/PageHeader';
import RecordList, { ListEmpty, NoCompany } from '@/Components/RecordList';
import StatCard from '@/Components/StatCard';
import { VatSettleButton } from '@/Components/VatCard';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { useTranslation } from '@/hooks/use-translation';
import { Head } from '@inertiajs/react';
import { ArrowDownLeftIcon, ArrowUpRightIcon, CircleCheckIcon, ClockIcon, PercentIcon, ScaleIcon } from 'lucide-react';
import { DIRECTION_ICONS, VAT_KINDS, useVatColumns, useVatPeriod } from './Partials/vatRecords';

const STANDING_ICONS = { settled: CircleCheckIcon, to_come: ClockIcon };

/**
 * The VAT list: every VAT amount that came in with a payment or went out to
 * a landlord, how much it is and the day it was received or paid, with
 * filters for money in or out. A contract's year is marked received or
 * paid from its row.
 */
export default function Index({ company, filters, period, facets, properties, summary, entries }) {
    const { t, formatCurrency, formatMoney } = useTranslation();
    const columns = useVatColumns();
    const vatPeriod = useVatPeriod();
    const title = t('vat.list.title');

    return (
        <DashboardLayout>
            <Head title={title} />

            <PageHeader breadcrumbs={[{ label: t('nav.payments') }, { label: title }]} title={title} count={entries?.total} description={t('vat.list.description')} />

            <FlashMessages errorKeys={['settled_on']} />

            {company === null ? (
                <NoCompany icon={PercentIcon} />
            ) : (
                <>
                    <section aria-label={t('vat.list.stats')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                        <StatCard icon={ArrowDownLeftIcon} tone="success" label={t('vat.figures.in')} value={formatCurrency(summary.in, company.currency)} detail={t('vat.figures.inDetail')} />
                        <StatCard icon={ArrowUpRightIcon} tone="gold" label={t('vat.figures.out')} value={formatCurrency(summary.out, company.currency)} detail={t('vat.figures.outDetail')} />
                        <StatCard icon={ScaleIcon} label={t('vat.figures.net')} value={formatCurrency(summary.net, company.currency)} detail={t('vat.figures.netDetail')} />
                        <StatCard
                            icon={ClockIcon}
                            tone="violet"
                            label={t('vat.figures.inToCome')}
                            value={formatCurrency(summary.inToCome, company.currency)}
                            detail={summary.outToCome > 0 ? t('vat.figures.outToCome', { amount: formatMoney(summary.outToCome, company.currency) }) : t('vat.figures.inToComeDetail')}
                        />
                    </section>

                    <RecordList
                        routeName="vat.index"
                        filters={filters}
                        period={period}
                        propertyFilter={properties}
                        facets={{
                            direction: facets.direction.map((option) => ({ ...option, label: t(`vat.directions.${option.value}`), icon: DIRECTION_ICONS[option.value] })),
                            kind: facets.kind.map((option) => ({ ...option, label: t(`vat.kinds.${option.value}`), icon: VAT_KINDS[option.value].icon })),
                            standing: facets.standing.map((option) => ({ ...option, label: t(`vat.standings.${option.value}`), icon: STANDING_ICONS[option.value] })),
                        }}
                        labels={{ direction: t('vat.filters.direction'), kind: t('vat.filters.kind'), standing: t('vat.filters.standing') }}
                        only={['entries', 'facets', 'summary']}
                        paginator={entries}
                        searchLabel={t('vat.list.searchLabel')}
                        searchPlaceholder={t('vat.list.searchPlaceholder')}
                        empty={<ListEmpty icon={PercentIcon} title={t('vat.list.empty.title')} description={t('vat.list.empty.description')} />}
                    >
                        <DataTable
                            columns={columns}
                            rows={entries.data}
                            actions={(entry) =>
                                entry.isYearly && (
                                    <div className="flex justify-end">
                                        <VatSettleButton entry={entry} direction={entry.direction} description={[entry.party, vatPeriod(entry), formatMoney(entry.amount, company.currency)].filter(Boolean).join(' · ')} />
                                    </div>
                                )
                            }
                        />
                    </RecordList>
                </>
            )}
        </DashboardLayout>
    );
}
