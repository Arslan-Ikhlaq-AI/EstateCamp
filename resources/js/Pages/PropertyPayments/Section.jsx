import FlashMessages from '@/Components/FlashMessages';
import PageHeader from '@/Components/PageHeader';
import PeriodFilter, { usePeriodLabel } from '@/Components/PeriodFilter';
import PropertyFilter from '@/Components/PropertyFilter';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { useTranslation } from '@/hooks/use-translation';
import { Head, Link, router } from '@inertiajs/react';
import {
    ArrowUpRightIcon,
    BanknoteIcon,
    Building2Icon,
    CoinsIcon,
    CreditCardIcon,
    FileStackIcon,
    HandCoinsIcon,
    LandmarkIcon,
    MapPinIcon,
    ReceiptIcon,
    ScrollTextIcon,
} from 'lucide-react';
import { CashHandoverButton } from '../Properties/Partials/CashHandover';
import PaymentSection, { InfoTip } from '../Properties/Partials/PaymentSection';
import {
    AgreementsBody,
    ContractChequesBody,
    ExpensesBody,
    IncomesBody,
    OutBankBody,
    OutCashBody,
    sectionFigures,
    ShortTermBankBody,
    UnpaidCashBody,
} from '../Properties/Partials/PaymentSectionBodies';

/**
 * Named periods the filter offers, as on a property's payments page.
 */
const PERIOD_PRESETS = ['this_month', 'next_month', 'last_month', 'this_quarter', 'next_quarter', 'last_quarter', 'this_year', 'last_year'];

/**
 * Each page: its name in the menu, the figures it adds up, its icon and
 * colour, and what it holds behind the ⓘ, as on a property's payments page.
 */
const SECTIONS = {
    'contract-cheques': { title: 'nav.payContractCheques', figures: 'cheques', icon: ScrollTextIcon, tone: 'brand', info: 'propertyPayments.sections.cheques.description' },
    'short-term-bank': { title: 'nav.payShortTermBank', figures: 'bank', icon: LandmarkIcon, tone: 'violet', info: 'propertyPayments.sections.bank.description' },
    'rent-and-cash': { title: 'nav.payRentAndCash', figures: 'cash', icon: BanknoteIcon, tone: 'emerald', info: 'propertyPayments.sections.unpaid.description' },
    'property-income': { title: 'nav.payPropertyIncome', figures: 'incomes', icon: CoinsIcon, tone: 'brand', info: 'propertyPayments.sections.incomes.description' },
    'landlord-cheques': { title: 'nav.payLandlordCheques', figures: 'agreements', icon: FileStackIcon, tone: 'gold', info: 'propertyPayments.out.description' },
    'bills-by-bank': { title: 'nav.payBillsByBank', figures: 'outBank', icon: CreditCardIcon, tone: 'violet', info: 'propertyPayments.sections.outBank.description' },
    'bills-and-cash': { title: 'nav.payBillsAndCash', figures: 'outCash', icon: HandCoinsIcon, tone: 'emerald', info: 'propertyPayments.sections.outCash.description' },
    expenses: { title: 'nav.payExpenses', figures: 'expenses', icon: ReceiptIcon, tone: 'orange', info: 'propertyPayments.sections.expenses.description' },
};

/**
 * The property a card is about: its name, code and place.
 */
function PropertyTitle({ property }) {
    const place = [property.area, property.city].filter(Boolean).join(', ');

    return (
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span dir="auto">{property.name}</span>
            {property.code && (
                <span className="rounded-md bg-muted px-1.5 font-mono text-xs leading-5 font-normal text-foreground/70 ring-1 ring-foreground/[0.06] ring-inset">
                    {property.code}
                </span>
            )}
            {place && (
                <span dir="auto" className="inline-flex items-center gap-1 text-[0.8125rem] font-normal tracking-normal text-muted-foreground">
                    <MapPinIcon aria-hidden="true" className="size-3.5 shrink-0" />
                    {place}
                </span>
            )}
        </span>
    );
}

/**
 * One kind of property payment, such as the contract cheques, on a page of
 * its own: the period and property filters, the figures for all the
 * properties shown, then a card for each property with that section's
 * figures and lists, worked on just as on the property's payments page,
 * with a link to it. Properties with nothing in it for the period are named
 * at the end instead of shown as empty cards.
 */
export default function Section({
    section,
    side,
    period,
    chosenProperty,
    properties,
    cards,
    quiet,
    totals,
    can,
    currency,
    chequeStatuses,
    banks,
    collectionMethods,
    billPaymentMethods,
    otherPaymentMethods,
}) {
    const { t, formatDate } = useTranslation();
    const { range } = usePeriodLabel();
    const periodLabel = range(period);
    const look = SECTIONS[section];
    const title = t(look.title);
    const figuresOf = (summary) => sectionFigures[look.figures](t, summary, formatDate(period.to));
    const reload = (query) =>
        router.get(
            route(`property-payments.${section}`),
            {
                ...(period.value ? { period: period.value } : {}),
                ...(chosenProperty ? { property: chosenProperty } : {}),
                ...query,
            },
            { preserveScroll: true, preserveState: true },
        );
    const changePeriod = (value) => reload({ period: value || undefined });
    const changeProperty = (value) => reload({ property: value || undefined });

    const body = (card) => {
        const { lists, summary, property } = card;
        const idPrefix = `property-${property.id}-`;
        const common = { currency, periodLabel };

        switch (section) {
            case 'contract-cheques':
                return <ContractChequesBody {...lists} {...common} statuses={chequeStatuses} banks={banks} readOnly={!can.manageContractCheques} idPrefix={idPrefix} />;
            case 'short-term-bank':
                return <ShortTermBankBody {...lists} {...common} statuses={chequeStatuses} banks={banks} canVerify={can.verifyBank} idPrefix={idPrefix} />;
            case 'rent-and-cash':
                return (
                    <UnpaidCashBody
                        {...lists}
                        {...common}
                        summary={summary}
                        propertyId={property.id}
                        period={period}
                        methods={collectionMethods}
                        banks={banks}
                        canCollect={can.workUnpaidCash}
                        canConfirm={can.confirmCash}
                    />
                );
            case 'property-income':
                return <IncomesBody {...lists} {...common} />;
            case 'landlord-cheques':
                return (
                    <AgreementsBody
                        {...lists}
                        {...common}
                        statuses={chequeStatuses}
                        banks={banks}
                        period={period}
                        showLandlords={can.seeLandlordCheques}
                        readOnly={!can.editOut}
                        idPrefix={idPrefix}
                    />
                );
            case 'bills-by-bank':
                return <OutBankBody {...lists} {...common} methods={billPaymentMethods} readOnly={!can.editOut} />;
            case 'bills-and-cash':
                return <OutCashBody {...lists} {...common} methods={billPaymentMethods} readOnly={!can.editOut} />;
            default:
                return <ExpensesBody {...lists} {...common} methods={otherPaymentMethods} readOnly={!can.editOut} />;
        }
    };

    const cardActions = (card) => (
        <>
            {can.confirmCash && card.handover && (
                <CashHandoverButton
                    receipts={card.handover.receipts}
                    incomes={card.handover.incomes}
                    bills={card.handover.bills}
                    others={card.handover.others}
                    kept={card.handover.kept}
                    currency={currency}
                    propertyId={card.property.id}
                    size="sm"
                />
            )}
            <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                aria-label={t('propertyPayments.pages.openLabel', { name: card.property.name })}
                render={
                    <Link
                        href={route('properties.payments', {
                            property: card.property.id,
                            ...(period.value ? { period: period.value } : {}),
                            ...(side === 'out' ? { tab: 'out' } : {}),
                        })}
                    />
                }
            >
                {t('propertyPayments.pages.open')}
                <ArrowUpRightIcon data-icon="inline-end" className="rtl:-scale-x-100" />
            </Button>
        </>
    );

    return (
        <DashboardLayout>
            <Head title={title} />

            <div className="flex flex-col gap-6">
                <PageHeader
                    breadcrumbs={[{ label: t('nav.payments') }, { label: title }]}
                    title={title}
                    actions={
                        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                            {properties.length > 1 && <PropertyFilter properties={properties} chosen={chosenProperty} onChange={changeProperty} />}
                            <div className="flex items-center gap-1.5 self-end sm:self-auto">
                                <InfoTip text={t('propertyPayments.periodHint', { period: periodLabel })} label={t('propertyPayments.periodHintLabel')} side="bottom" />
                                <PeriodFilter period={period} onChange={changePeriod} presets={PERIOD_PRESETS} allowsAll={false} compact />
                            </div>
                        </div>
                    }
                />

                <FlashMessages errorKeys={['invoice']} />

                {properties.length === 0 ? (
                    <Empty className="rounded-2xl border border-dashed bg-card py-14">
                        <EmptyHeader>
                            <EmptyMedia variant="icon">
                                <Building2Icon />
                            </EmptyMedia>
                            <EmptyTitle>{t('propertyPayments.pages.noProperties.title')}</EmptyTitle>
                            <EmptyDescription>{t('propertyPayments.pages.noProperties.description')}</EmptyDescription>
                        </EmptyHeader>
                    </Empty>
                ) : (
                    <>
                        {!chosenProperty && (
                            <PaymentSection
                                tone={look.tone}
                                icon={look.icon}
                                title={t('propertyPayments.pages.allProperties')}
                                description={`${t('propertyPayments.pages.properties', { count: cards.length })} · ${periodLabel}`}
                                info={t(look.info)}
                                currency={currency}
                                figures={cards.length > 0 ? figuresOf(totals) : undefined}
                            />
                        )}

                        {cards.length === 0 && (
                            <Empty className="rounded-2xl border border-dashed bg-card py-14">
                                <EmptyHeader>
                                    <EmptyMedia variant="icon">
                                        <look.icon />
                                    </EmptyMedia>
                                    <EmptyTitle>{t('propertyPayments.pages.allClear.title', { period: periodLabel })}</EmptyTitle>
                                    <EmptyDescription>{t('propertyPayments.pages.allClear.description')}</EmptyDescription>
                                </EmptyHeader>
                            </Empty>
                        )}

                        {cards.map((card) => (
                            <PaymentSection
                                key={card.property.id}
                                tone={look.tone}
                                icon={Building2Icon}
                                title={<PropertyTitle property={card.property} />}
                                info={chosenProperty ? t(look.info) : undefined}
                                currency={currency}
                                summary={figuresOf(card.summary)}
                                actions={cardActions(card)}
                            >
                                {body(card)}
                            </PaymentSection>
                        ))}

                        {quiet.length > 0 && (
                            <div className="flex flex-col gap-3 rounded-2xl bg-muted/50 px-5 py-4 ring-1 ring-foreground/[0.06]">
                                <p className="text-[0.8125rem] text-muted-foreground">{t('propertyPayments.pages.quiet', { period: periodLabel })}</p>
                                <div className="flex flex-wrap gap-2">
                                    {quiet.map((property) => (
                                        <button
                                            key={property.id}
                                            type="button"
                                            onClick={() => changeProperty(String(property.id))}
                                            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-card px-3 text-[0.8125rem] font-medium ring-1 ring-foreground/10 transition-colors hover:bg-muted"
                                        >
                                            <Building2Icon aria-hidden="true" className="size-3.5 text-muted-foreground" />
                                            <span dir="auto">{property.name}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>
        </DashboardLayout>
    );
}
