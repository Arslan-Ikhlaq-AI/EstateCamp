import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { CashHandoversSheet } from './CashHandover';
import IncomingCheques from './IncomingCheques';
import MaintenanceBillsPanel from './MaintenanceBillsPanel';
import OtherPaymentsPanel from './OtherPaymentsPanel';
import OutgoingAgreements from './OutgoingAgreements';
import { SectionEmpty, SectionPart } from './PaymentSection';
import PropertyIncomePanel from './PropertyIncomePanel';
import RentalReceipts from './RentalReceipts';
import ShortTermCollect from './ShortTermCollect';

/**
 * How money is taken or paid on the payments pages: cash stays with the
 * camp boss, a transfer or a cheque goes through the bank.
 */
const PAGE_METHODS = ['cash', 'bank_transfer', 'cheque'];

/**
 * The page's ways of paying, out of those `allowed`.
 */
export const pageMethods = (allowed) => PAGE_METHODS.filter((method) => allowed.includes(method));

/**
 * Each section's one-line figures, from its summary, as both a property's
 * payments page and the side menu's payments pages show them.
 */
export const sectionFigures = {
    cheques: (t, cheques) => [
        { tone: 'brand', label: t('propertyPayments.figures.expected'), amount: cheques.expected.amount },
        { tone: 'success', label: t('propertyPayments.figures.received'), amount: cheques.received.amount },
        { tone: 'gold', label: t('propertyPayments.figures.pending'), amount: cheques.waiting.amount },
        { tone: 'danger', label: t('propertyPayments.figures.failed'), amount: cheques.failed.amount },
        ...(cheques.settled.count > 0 ? [{ tone: 'brand', label: t('propertyPayments.figures.settledOtherwise'), amount: cheques.settled.amount }] : []),
    ],
    bank: (t, bank) => [
        { tone: 'success', label: t('propertyPayments.figures.inBank'), amount: bank.received },
        { tone: 'brand', label: t('propertyPayments.figures.transfersApproved'), amount: bank.transfers.amount },
        ...(bank.notVerified.count > 0 ? [{ tone: 'gold', label: t('propertyPayments.figures.notVerified'), amount: bank.notVerified.amount }] : []),
        { tone: 'brand', label: t('propertyPayments.figures.chequesApproved'), amount: bank.chequesCashed.amount },
        { tone: 'gold', label: t('propertyPayments.figures.chequesPending'), amount: bank.chequesWaiting.amount },
        ...(bank.chequesFailed.count > 0 ? [{ tone: 'danger', label: t('propertyPayments.figures.failed'), amount: bank.chequesFailed.amount }] : []),
    ],
    cash: (t, cash) => [
        { tone: 'danger', label: t('propertyPayments.figures.toCollect'), amount: cash.toCollect },
        { tone: 'brand', label: t('propertyPayments.figures.collected'), amount: cash.collected.amount },
        { tone: 'gold', label: t('propertyPayments.figures.withCampBoss'), amount: cash.withCampBoss.amount },
        ...(cash.withAreaManager?.count > 0 ? [{ tone: 'brand', label: t('propertyPayments.figures.withAreaManager'), amount: cash.withAreaManager.amount }] : []),
        { tone: 'success', label: t('propertyPayments.figures.handedOver'), amount: cash.handedOver.amount },
        // Left with the camp boss at the last handover for the next expenses, or, below nothing, still owed to them.
        ...(cash.keptByCampBoss
            ? [{ tone: cash.keptByCampBoss > 0 ? 'gold' : 'danger', label: t(`propertyPayments.figures.${cash.keptByCampBoss > 0 ? 'keptByCampBoss' : 'owedToCampBoss'}`), amount: Math.abs(cash.keptByCampBoss) }]
            : []),
    ],
    incomes: (t, incomes) => [
        { tone: 'success', label: t('propertyPayments.figures.incomeReceived'), amount: incomes.received.amount },
        { tone: 'brand', label: t('propertyPayments.figures.incomeCash'), amount: incomes.cash.amount },
        { tone: 'brand', label: t('propertyPayments.figures.incomeBank'), amount: incomes.bank.amount },
        { tone: 'gold', label: t('propertyPayments.figures.incomeWithCampBoss'), amount: incomes.withCampBoss.amount },
    ],
    agreements: (t, agreements, dueBy) => [
        { tone: 'gold', label: t('propertyPayments.figures.dueBy', { date: dueBy }), amount: agreements.due },
        { tone: 'success', label: t('propertyPayments.figures.paid'), amount: agreements.paid },
        { tone: 'muted', label: t('propertyPayments.figures.leftOnAgreements'), amount: agreements.left },
    ],
    outBank: (t, outBank) => [
        { tone: 'brand', label: t('propertyPayments.figures.maintenanceBills'), amount: outBank.bills.amount },
        { tone: 'brand', label: t('propertyPayments.figures.byCheque'), amount: outBank.byCheque.amount },
    ],
    outCash: (t, outCash) => [
        { tone: 'danger', label: t('propertyPayments.figures.stillToPay'), amount: outCash.toPay.amount },
        { tone: 'brand', label: t('propertyPayments.figures.paidInCash'), amount: outCash.spent.amount },
        { tone: 'gold', label: t('propertyPayments.figures.toSettle'), amount: outCash.toSettle.amount },
    ],
    expenses: (t, expenses) => [
        { tone: 'success', label: t('propertyPayments.figures.expensePaid'), amount: expenses.paid.amount },
        { tone: 'brand', label: t('propertyPayments.figures.incomeCash'), amount: expenses.cash.amount },
        { tone: 'brand', label: t('propertyPayments.figures.incomeBank'), amount: expenses.bank.amount },
        { tone: 'danger', label: t('propertyPayments.figures.stillToPay'), amount: expenses.toPay.amount },
        { tone: 'gold', label: t('propertyPayments.figures.toSettle'), amount: expenses.withCampBoss.amount },
    ],
};

/**
 * Money in 1: the contract cheques to follow until cashed, then those the
 * client settled by cash or transfer instead. `idPrefix` keeps the search
 * fields apart where several properties share a page.
 */
export function ContractChequesBody({ contractCheques, settledCheques, statuses, banks, currency, periodLabel, readOnly, idPrefix = '' }) {
    const { t } = useTranslation();

    return (
        <>
            <div className="pt-3">
                <IncomingCheques
                    cheques={contractCheques}
                    statuses={statuses}
                    banks={banks}
                    currency={currency}
                    searchId={`${idPrefix}contract-cheques-search`}
                    readOnly={readOnly}
                    empty={{
                        title: t('propertyPayments.sections.cheques.empty.title', { period: periodLabel }),
                        description: t('propertyPayments.sections.cheques.empty.description'),
                    }}
                />
            </div>
            {settledCheques.length > 0 && (
                <SectionPart title={t('propertyPayments.sections.cheques.settled')} count={settledCheques.length} hint={t('propertyPayments.sections.cheques.settledHint')}>
                    <IncomingCheques
                        cheques={settledCheques}
                        statuses={statuses}
                        banks={banks}
                        currency={currency}
                        searchId={`${idPrefix}settled-cheques-search`}
                        readOnly={readOnly}
                        empty={{ title: '', description: '' }}
                    />
                </SectionPart>
            )}
        </>
    );
}

/**
 * Money in 2: the short-term cheques and bank transfers, for an admin to
 * approve (`canVerify`).
 */
export function ShortTermBankBody({ rentalCheques, bankReceipts, statuses, banks, currency, periodLabel, canVerify, idPrefix = '' }) {
    const { t } = useTranslation();

    return (
        <>
            <SectionPart title={t('propertyPayments.sections.bank.cheques')} count={rentalCheques.length} hint={t('propertyPayments.sections.bank.chequesHint')}>
                <IncomingCheques
                    cheques={rentalCheques}
                    statuses={statuses}
                    banks={banks}
                    currency={currency}
                    searchId={`${idPrefix}rental-cheques-search`}
                    readOnly={!canVerify}
                    empty={{
                        title: t('propertyPayments.sections.bank.chequesEmpty.title', { period: periodLabel }),
                        description: t('propertyPayments.sections.bank.chequesEmpty.description'),
                    }}
                />
            </SectionPart>
            <SectionPart
                title={t('propertyPayments.sections.bank.receipts')}
                count={bankReceipts.length}
                hint={t(`propertyPayments.sections.bank.${canVerify ? 'receiptsHintAdmin' : 'receiptsHint'}`)}
            >
                <RentalReceipts
                    receipts={bankReceipts}
                    currency={currency}
                    showBank
                    canCheck={canVerify}
                    empty={t('propertyPayments.sections.bank.receiptsEmpty', { period: periodLabel })}
                />
            </SectionPart>
        </>
    );
}

/**
 * Money in 3: the short-term rent still owed, to record as cash, a
 * transfer or a cheque (`canCollect`), and the cash taken, with the camp
 * boss (or the area manager who took it) until an admin (`canConfirm`)
 * confirms receiving it; then the handovers confirmed in the period, with
 * what the admin took and what was left with the camp boss.
 */
export function UnpaidCashBody({ rentals, cashReceipts, handovers = [], summary, propertyId, period, periodLabel, currency, methods, banks, canCollect, canConfirm }) {
    const { t } = useTranslation();
    const hasPermission = useCan();

    return (
        <>
            {canCollect && hasPermission('rent_collections.create') && (
                <SectionPart title={t('propertyPayments.sections.unpaid.collect')} count={summary.owing} hint={t('propertyPayments.sections.unpaid.collectHint')}>
                    <ShortTermCollect
                        rentals={rentals}
                        currency={currency}
                        propertyId={propertyId}
                        period={period}
                        periodLabel={periodLabel}
                        methods={pageMethods(methods)}
                        banks={banks}
                    />
                </SectionPart>
            )}
            <SectionPart
                title={t('propertyPayments.sections.unpaid.receipts')}
                count={cashReceipts.length}
                hint={!canConfirm && summary.withCampBoss.count > 0 ? t('propertyPayments.sections.unpaid.awaitingAdmin') : null}
            >
                <RentalReceipts
                    receipts={cashReceipts}
                    currency={currency}
                    showHandover
                    canHandOver={canConfirm}
                    empty={t('propertyPayments.sections.unpaid.receiptsEmpty', { period: periodLabel })}
                />
            </SectionPart>
            {handovers.length > 0 && (
                <SectionPart title={t('propertyPayments.handovers.title')} count={handovers.length} hint={t('propertyPayments.handovers.hint')}>
                    <CashHandoversSheet handovers={handovers} currency={currency} />
                </SectionPart>
            )}
        </>
    );
}

/**
 * Money in 4: the property's own income, such as parking.
 */
export function IncomesBody({ incomes, currency, periodLabel }) {
    const { t } = useTranslation();

    return (
        <SectionPart title={t('propertyPayments.sections.incomes.list')} count={incomes.length}>
            {incomes.length === 0 ? (
                <SectionEmpty>{t('propertyPayments.sections.incomes.empty', { period: periodLabel })}</SectionEmpty>
            ) : (
                <PropertyIncomePanel incomes={incomes} currency={currency} />
            )}
        </SectionPart>
    );
}

/**
 * Money out: the maintenance bills paid by cheque or bank transfer.
 */
export function OutBankBody({ bankBills, currency, methods, periodLabel, readOnly }) {
    const { t } = useTranslation();

    return (
        <SectionPart title={t('propertyPayments.sections.outBank.bills')} count={bankBills.length}>
            {bankBills.length === 0 ? (
                <SectionEmpty>{t('propertyPayments.sections.outBank.billsEmpty', { period: periodLabel })}</SectionEmpty>
            ) : (
                <MaintenanceBillsPanel bills={bankBills} currency={currency} methods={pageMethods(methods)} readOnly={readOnly} />
            )}
        </SectionPart>
    );
}

/**
 * Money out: the bills still to pay, and those the camp boss paid in cash.
 */
export function OutCashBody({ billsToPay, cashBills, currency, methods, periodLabel, readOnly }) {
    const { t } = useTranslation();

    return (
        <>
            <SectionPart title={t('propertyPayments.sections.outCash.toPay')} count={billsToPay.length} hint={t('propertyPayments.sections.outCash.toPayHint')}>
                {billsToPay.length === 0 ? (
                    <SectionEmpty>{t('propertyPayments.sections.outCash.toPayEmpty')}</SectionEmpty>
                ) : (
                    <MaintenanceBillsPanel bills={billsToPay} currency={currency} methods={pageMethods(methods)} readOnly={readOnly} />
                )}
            </SectionPart>
            <SectionPart title={t('propertyPayments.sections.outCash.paid')} count={cashBills.length}>
                {cashBills.length === 0 ? (
                    <SectionEmpty>{t('propertyPayments.sections.outCash.paidEmpty', { period: periodLabel })}</SectionEmpty>
                ) : (
                    <MaintenanceBillsPanel bills={cashBills} currency={currency} methods={pageMethods(methods)} showHandover readOnly={readOnly} />
                )}
            </SectionPart>
        </>
    );
}

/**
 * Money out: the property's expenses, such as a permit fee.
 */
export function ExpensesBody({ expenses, currency, methods, periodLabel, readOnly }) {
    const { t } = useTranslation();

    return (
        <SectionPart title={t('propertyPayments.sections.expenses.list')} count={expenses.length}>
            {expenses.length === 0 ? (
                <SectionEmpty>{t('propertyPayments.sections.expenses.empty', { period: periodLabel })}</SectionEmpty>
            ) : (
                <OtherPaymentsPanel payments={expenses} currency={currency} methods={pageMethods(methods)} readOnly={readOnly} />
            )}
        </SectionPart>
    );
}

/**
 * Money out: the cheques to the landlord and the maintenance contractors.
 */
export function AgreementsBody({ agreements, currency, statuses, banks, period, periodLabel, showLandlords, readOnly, idPrefix = '' }) {
    return (
        <OutgoingAgreements
            agreements={agreements}
            currency={currency}
            statuses={statuses}
            banks={banks}
            period={period}
            periodLabel={periodLabel}
            showLandlords={showLandlords}
            readOnly={readOnly}
            idPrefix={idPrefix}
        />
    );
}
