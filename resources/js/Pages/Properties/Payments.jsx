import FlashMessages from '@/Components/FlashMessages';
import PeriodFilter, { usePeriodLabel } from '@/Components/PeriodFilter';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { Head, Link, router } from '@inertiajs/react';
import {
    BanknoteIcon,
    CoinsIcon,
    FileStackIcon,
    LandmarkIcon,
    ReceiptIcon,
    ScrollTextIcon,
    ZapIcon,
} from 'lucide-react';
import { useState } from 'react';
import { CashHandoverButton } from './Partials/CashHandover';
import PaymentSection, { InfoTip, SectionEmpty, SectionPart } from './Partials/PaymentSection';
import {
    AgreementsBody,
    ContractChequesBody,
    ExpensesBody,
    IncomesBody,
    OutBankBody,
    OutCashBody,
    pageMethods,
    sectionFigures,
    ShortTermBankBody,
    UnpaidCashBody,
} from './Partials/PaymentSectionBodies';
import PaymentSideTabs from './Partials/PaymentSideTabs';
import PaymentsHeader from './Partials/PaymentsHeader';
import PeriodSummary, { StickySummary } from './Partials/PeriodSummary';
import UtilityMetersPanel from './Partials/UtilityMetersPanel';

/**
 * Named periods the filter offers, looking both back and ahead; any month
 * or range of days can be chosen too.
 */
const PERIOD_PRESETS = ['this_month', 'next_month', 'last_month', 'this_quarter', 'next_quarter', 'last_quarter', 'this_year', 'last_year'];

/**
 * The payments out sections in page order, each with its own view and edit permission.
 */
const OUT_SECTIONS = ['agreements', 'utilities', 'bank', 'cash', 'expenses'];

/**
 * A property's payments over a period, in and out, switched by two
 * buttons. Payments in come in three numbered sections, each with its own
 * figures: the contract cheques an admin follows until they are cashed;
 * what short-term rentals paid into the bank (transfers, and cheques once
 * submitted); and what they still owe, where a payment is recorded as
 * cash, a transfer or a cheque. Cash stays there with the camp boss until
 * an admin confirms receiving it; the rest moves to the bank section.
 * Then the property's own income, such as parking, which counts in the
 * revenue. Payments out the same way round: the cheques to the landlord
 * and the maintenance contractors; bills paid by cheque or bank
 * transfer; those still to pay or paid in cash by the camp boss; then the
 * property's own expenses, such as electricity, mirroring its income.
 * Out section 2 holds the property's electricity and water meters: each
 * meter has a row for every month, empty until its bill is entered and
 * paid. Below both, the period in short: the camp boss's cash to hand over, and
 * the income, expenses and profit. The header holds it together like a
 * spreadsheet's title bar and toolbar: the two buttons that add an expense
 * or an income, then the switch between in and out and the period, with
 * what the period lists behind the info button.
 */
export default function Payments({
    property,
    period,
    tab: initialTab,
    incoming,
    outgoing,
    summary,
    can,
    chequeStatuses,
    banks,
    collectionMethods,
    billPaymentMethods,
    otherPaymentMethods,
    currency,
    today,
}) {
    const { t, formatDate } = useTranslation();
    // `can` holds what the server decided for this page, such as confirming cash.
    const hasPermission = useCan();
    const { range } = usePeriodLabel();
    const periodLabel = range(period);
    const [tab, setTab] = useState(initialTab);
    const changePeriod = (value) =>
        router.get(
            route('properties.payments', property.id),
            { ...(value ? { period: value } : {}), ...(tab === 'out' ? { tab } : {}) },
            { preserveScroll: true, preserveState: true },
        );
    const { utilities } = summary;
    const hasMeters = outgoing.hasMeters;
    const outLists = ['meters', 'bankBills', 'billsToPay', 'cashBills', 'expenses'];
    const counts = {
        in:
            incoming.contractCheques.length +
            incoming.settledCheques.length +
            incoming.rentalCheques.length +
            incoming.bankReceipts.length +
            incoming.cashReceipts.length +
            incoming.incomes.length,
        out: outLists.reduce((count, list) => count + outgoing[list].length, outgoing.agreements.length),
    };
    const handoverButton = (size) =>
        can.confirmCash && (
            <CashHandoverButton
                receipts={incoming.cashReceipts}
                incomes={incoming.incomes}
                bills={outgoing.cashBills}
                others={[...outgoing.expenses, ...outgoing.utilityBills].filter((payment) => payment.status === 'paid' && payment.method === 'cash')}
                kept={summary.campBoss.kept}
                currency={currency}
                propertyId={property.id}
                size={size}
            />
        );
    // Each payments out section has its own view and edit permission; those the user may not view are left out and the rest numbered in order.
    const out = can.out;
    const outNumber = (section) => OUT_SECTIONS.filter((key) => out[key].view).indexOf(section) + 1;
    const workUtilities = out.utilities.edit && hasPermission('utility_bills.pay');

    return (
        <DashboardLayout>
            <Head title={`${t('propertyPayments.title')} · ${property.name}`} />

            <Tabs value={tab} onValueChange={setTab} className="flex-col gap-5">
                <PaymentsHeader
                    breadcrumbs={[
                        { label: t('properties.title'), href: route('properties.index') },
                        { label: property.name, href: route('properties.show', property.id) },
                        { label: t('propertyPayments.title') },
                    ]}
                    title={t('propertyPayments.title')}
                    property={property}
                    summary={summary}
                    periodLabel={periodLabel}
                    currency={currency}
                    actions={
                        <>
                            {hasPermission('other_payments.create') && out.expenses.edit && (
                                <Button
                                    variant="outline"
                                    nativeButton={false}
                                    className="h-10 rounded-full border-amber-300/80 bg-amber-50 px-4.5 font-semibold text-amber-800 hover:border-amber-400 hover:bg-amber-100 hover:text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200"
                                    render={<Link href={route('other-payments.create', { property: property.id })} />}
                                >
                                    <ReceiptIcon data-icon="inline-start" className="text-amber-600 dark:text-amber-300" />
                                    {t('propertyPayments.addExpense')}
                                </Button>
                            )}
                            {hasPermission('property_income.create') && (
                                <Button nativeButton={false} className="h-10 rounded-full px-4.5 font-semibold shadow-md shadow-brand-royal/25" render={<Link href={route('property-incomes.create', { property: property.id })} />}>
                                    <CoinsIcon data-icon="inline-start" />
                                    {t('propertyPayments.addIncome')}
                                </Button>
                            )}
                        </>
                    }
                >
                    <PaymentSideTabs counts={counts} />
                    <div className="flex items-center gap-1.5 self-end sm:self-auto">
                        <InfoTip text={t('propertyPayments.periodHint', { period: periodLabel })} label={t('propertyPayments.periodHintLabel')} side="bottom" />
                        <PeriodFilter
                            period={period}
                            onChange={changePeriod}
                            presets={PERIOD_PRESETS}
                            allowsAll={false}
                            compact
                            large
                            className="me-0.5"
                        />
                    </div>
                </PaymentsHeader>

                <FlashMessages errorKeys={['invoice']} />

                <TabsContent value="in" className="flex flex-col gap-6">
                    <PaymentSection
                        number={1}
                        tone="brand"
                        icon={ScrollTextIcon}
                        title={t('propertyPayments.sections.cheques.title')}
                        owner={t('propertyPayments.owners.admin')}
                        currency={currency}
                        summary={sectionFigures.cheques(t, summary.cheques)}
                    >
                        <ContractChequesBody
                            contractCheques={incoming.contractCheques}
                            settledCheques={incoming.settledCheques}
                            statuses={chequeStatuses}
                            banks={banks}
                            currency={currency}
                            periodLabel={periodLabel}
                            readOnly={!can.manageContractCheques}
                        />
                    </PaymentSection>

                    <PaymentSection
                        number={2}
                        tone="violet"
                        icon={LandmarkIcon}
                        title={t('propertyPayments.sections.bank.title')}
                        owner={t('propertyPayments.owners.admin')}
                        info={t('propertyPayments.sections.bank.description')}
                        currency={currency}
                        summary={sectionFigures.bank(t, summary.bank)}
                    >
                        <ShortTermBankBody
                            rentalCheques={incoming.rentalCheques}
                            bankReceipts={incoming.bankReceipts}
                            statuses={chequeStatuses}
                            banks={banks}
                            currency={currency}
                            periodLabel={periodLabel}
                            canVerify={can.verifyBank}
                        />
                    </PaymentSection>

                    <PaymentSection
                        number={3}
                        tone="emerald"
                        icon={BanknoteIcon}
                        title={t('propertyPayments.sections.unpaid.title')}
                        owner={t('propertyPayments.owners.handover')}
                        info={t('propertyPayments.sections.unpaid.description')}
                        currency={currency}
                        actions={handoverButton('default')}
                        summary={sectionFigures.cash(t, summary.cash)}
                    >
                        <UnpaidCashBody
                            rentals={incoming.rentals}
                            cashReceipts={incoming.cashReceipts}
                            handovers={incoming.handovers}
                            summary={summary.cash}
                            propertyId={property.id}
                            period={period}
                            periodLabel={periodLabel}
                            currency={currency}
                            methods={collectionMethods}
                            banks={banks}
                            canCollect={can.workUnpaidCash}
                            canConfirm={can.confirmCash}
                        />
                    </PaymentSection>

                    <PaymentSection
                        number={4}
                        tone="brand"
                        icon={CoinsIcon}
                        title={t('propertyPayments.sections.incomes.title')}
                        owner={t('propertyPayments.owners.campBoss')}
                        info={t('propertyPayments.sections.incomes.description')}
                        currency={currency}
                        summary={sectionFigures.incomes(t, summary.incomes)}
                    >
                        <IncomesBody incomes={incoming.incomes} currency={currency} periodLabel={periodLabel} />
                    </PaymentSection>
                </TabsContent>

                <TabsContent value="out" className="flex flex-col gap-6">
                    {!OUT_SECTIONS.some((section) => out[section].view) && (
                        <p className="rounded-2xl bg-muted/50 px-5 py-10 text-center text-sm text-muted-foreground">{t('propertyPayments.out.noAccess')}</p>
                    )}
                    {out.agreements.view && (
                        <PaymentSection
                            number={outNumber('agreements')}
                            tone="gold"
                            icon={FileStackIcon}
                            title={t('propertyPayments.sections.agreements.title')}
                            info={t(`propertyPayments.out.${can.seeLandlordCheques ? 'description' : 'descriptionCompanies'}`)}
                            currency={currency}
                            summary={sectionFigures.agreements(t, summary.agreements, formatDate(period.to))}
                        >
                            <AgreementsBody
                                agreements={outgoing.agreements}
                                currency={currency}
                                statuses={chequeStatuses}
                                banks={banks}
                                period={period}
                                periodLabel={periodLabel}
                                showLandlords={can.seeLandlordCheques}
                                readOnly={!out.agreements.edit}
                            />
                        </PaymentSection>
                    )}

                    {out.utilities.view && (
                        <PaymentSection
                            number={outNumber('utilities')}
                            tone="gold"
                            icon={ZapIcon}
                            title={t('propertyPayments.sections.utilities.title')}
                            info={t('propertyPayments.sections.utilities.description')}
                            currency={currency}
                            summary={[
                                { tone: 'success', label: t('propertyPayments.figures.utilitiesPaid'), amount: utilities.paid.amount },
                                { tone: 'danger', label: t('propertyPayments.figures.metersToPay'), number: utilities.toPay },
                                { tone: 'gold', label: t('propertyPayments.figures.toSettle'), amount: utilities.withCampBoss.amount },
                            ]}
                        >
                            <SectionPart
                                title={t('propertyPayments.sections.utilities.list')}
                                count={outgoing.meters.length}
                                hint={outgoing.meters.length > 0 && workUtilities ? t('propertyPayments.sections.utilities.hint') : null}
                            >
                                {outgoing.meters.length === 0 ? (
                                    <SectionEmpty>
                                        {t(`propertyPayments.sections.utilities.${hasMeters ? 'noMonths' : 'empty'}`, { period: periodLabel })}
                                        {!hasMeters && hasPermission('properties.edit') && (
                                            <>
                                                {' '}
                                                <Link href={`${route('properties.edit', property.id)}#step-meters`} className="font-medium text-brand-ink underline-offset-4 hover:underline">
                                                    {t('propertyPayments.sections.utilities.addMeters')}
                                                </Link>
                                            </>
                                        )}
                                    </SectionEmpty>
                                ) : (
                                    <UtilityMetersPanel
                                        rows={outgoing.meters}
                                        currency={currency}
                                        methods={pageMethods(otherPaymentMethods)}
                                        today={today}
                                        readOnly={!workUtilities}
                                    />
                                )}
                            </SectionPart>
                        </PaymentSection>
                    )}

                    {out.bank.view && (
                        <PaymentSection
                            number={outNumber('bank')}
                            tone="violet"
                            icon={LandmarkIcon}
                            title={t('propertyPayments.sections.outBank.title')}
                            info={t('propertyPayments.sections.outBank.description')}
                            currency={currency}
                            summary={sectionFigures.outBank(t, summary.outBank)}
                        >
                            <OutBankBody bankBills={outgoing.bankBills} currency={currency} methods={billPaymentMethods} periodLabel={periodLabel} readOnly={!out.bank.edit} />
                        </PaymentSection>
                    )}

                    {out.cash.view && (
                        <PaymentSection
                            number={outNumber('cash')}
                            tone="emerald"
                            icon={BanknoteIcon}
                            title={t('propertyPayments.sections.outCash.title')}
                            info={t('propertyPayments.sections.outCash.description')}
                            currency={currency}
                            summary={sectionFigures.outCash(t, summary.outCash)}
                        >
                            <OutCashBody
                                billsToPay={outgoing.billsToPay}
                                cashBills={outgoing.cashBills}
                                currency={currency}
                                methods={billPaymentMethods}
                                periodLabel={periodLabel}
                                readOnly={!out.cash.edit}
                            />
                        </PaymentSection>
                    )}

                    {out.expenses.view && (
                        <PaymentSection
                            number={outNumber('expenses')}
                            tone="orange"
                            icon={ReceiptIcon}
                            title={t('propertyPayments.sections.expenses.title')}
                            info={t('propertyPayments.sections.expenses.description')}
                            currency={currency}
                            summary={sectionFigures.expenses(t, summary.propertyExpenses)}
                        >
                            <ExpensesBody expenses={outgoing.expenses} currency={currency} methods={otherPaymentMethods} periodLabel={periodLabel} readOnly={!out.expenses.edit} />
                        </PaymentSection>
                    )}
                </TabsContent>

                <PeriodSummary id="period-summary" summary={summary} periodLabel={periodLabel} currency={currency} handover={handoverButton('default')} />
                <StickySummary summary={summary} periodLabel={periodLabel} currency={currency} targetId="period-summary" />
            </Tabs>
        </DashboardLayout>
    );
}
