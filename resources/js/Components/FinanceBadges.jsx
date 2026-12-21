import { ToneBadge } from '@/Components/LeasingBadges';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import {
    BadgePercentIcon,
    BanIcon,
    BanknoteIcon,
    CarIcon,
    CircleAlertIcon,
    CircleCheckIcon,
    ClockIcon,
    CoinsIcon,
    CreditCardIcon,
    DropletsIcon,
    FileSignatureIcon,
    FileStackIcon,
    FlameIcon,
    GavelIcon,
    HammerIcon,
    HandCoinsIcon,
    KeyRoundIcon,
    LandmarkIcon,
    MegaphoneIcon,
    PackageIcon,
    PercentIcon,
    PiggyBankIcon,
    ReceiptIcon,
    RecycleIcon,
    ScrollTextIcon,
    ShieldCheckIcon,
    ShieldIcon,
    SofaIcon,
    SparklesIcon,
    StampIcon,
    Trash2Icon,
    TruckIcon,
    UsersRoundIcon,
    UtensilsIcon,
    WashingMachineIcon,
    WavesIcon,
    WifiIcon,
    WrenchIcon,
    ZapIcon,
} from 'lucide-react';

/**
 * Each kind of money movement in the payments overview: its icon, its
 * colour (fixed per kind, so a filter never repaints the others) and the
 * page that lists it. A property's own expenses and income are the
 * "other" bucket of their side; the income reports take the bills out of
 * the expenses (`bill`).
 */
export const CASH_CATEGORIES = {
    client_payment: { icon: FileSignatureIcon, color: 'var(--cash-clients)', routeName: 'payments.index' },
    rental_payment: { icon: KeyRoundIcon, color: 'var(--cash-rentals)', routeName: 'rental-payments.index' },
    property_income: { icon: CoinsIcon, color: 'var(--cash-other)', routeName: null },
    landlord_rent: { icon: LandmarkIcon, color: 'var(--cash-landlords)', routeName: 'cheques.index' },
    maintenance: { icon: WrenchIcon, color: 'var(--cash-maintenance)', routeName: 'maintenance-bills.index' },
    maintenance_contract: { icon: FileStackIcon, color: 'var(--cash-contracts)', routeName: 'cheques.index' },
    salary: { icon: UsersRoundIcon, color: 'var(--cash-salaries)', routeName: 'salaries.index' },
    other_payment: { icon: ReceiptIcon, color: 'var(--cash-other)', routeName: null },
    bill: { icon: ZapIcon, color: 'var(--cash-utilities)', routeName: null },
    commission: { icon: PercentIcon, color: 'var(--cash-commission)', routeName: 'commissions.index' },
    deposit: { icon: ShieldCheckIcon, color: 'var(--cash-deposit)', routeName: 'deposits.index' },
    extra_income: { icon: BadgePercentIcon, color: 'var(--cash-extra-income)', routeName: 'extra-incomes.index' },
    extra_paid_out: { icon: PiggyBankIcon, color: 'var(--cash-extra-out)', routeName: 'extra-payments.index' },
};

/**
 * The ledger's categories by direction. The extra payments' (commissions,
 * deposits, extra income and what was paid out of them) are only there for
 * a company that counts them as revenue, so pages keep those `present` in
 * their totals.
 */
export const CASH_IN = ['client_payment', 'rental_payment', 'property_income', 'commission', 'deposit', 'extra_income'];
export const CASH_OUT = ['landlord_rent', 'salary', 'maintenance', 'maintenance_contract', 'other_payment', 'extra_paid_out'];

/**
 * The categories of `list` that `totals` has, in order.
 */
export const presentCategories = (list, totals) => list.filter((category) => totals?.[category] !== undefined);

/**
 * What a property expense is for, as an icon beside its name.
 */
export const EXPENSE_TYPE_ICONS = {
    electricity: ZapIcon,
    water: DropletsIcon,
    electricity_water: ZapIcon,
    gas: FlameIcon,
    drainage: WavesIcon,
    internet_phone: WifiIcon,
    cleaning: SparklesIcon,
    supplies: PackageIcon,
    furniture: SofaIcon,
    transport: TruckIcon,
    government_fees: StampIcon,
    security: ShieldIcon,
    waste: Trash2Icon,
    other: ReceiptIcon,
};

/**
 * Where a property's income comes from, as an icon beside its name.
 */
export const INCOME_TYPE_ICONS = {
    parking: CarIcon,
    laundry: WashingMachineIcon,
    canteen: UtensilsIcon,
    utility_charges: ZapIcon,
    damages: HammerIcon,
    fines: GavelIcon,
    keys_cards: KeyRoundIcon,
    advertising: MegaphoneIcon,
    scrap_sale: RecycleIcon,
    other: CoinsIcon,
};

export const METHOD_ICONS = { cash: BanknoteIcon, bank_transfer: LandmarkIcon, cheque: ScrollTextIcon, card: CreditCardIcon, deposit: ShieldCheckIcon };

/**
 * Where a transaction in the ledger opens: the payment, receipt, voucher,
 * lease, maintenance contract, staff member or rental behind it, or for
 * a property's own expense or income its property's payments.
 */
export function transactionHref(row) {
    switch (row.category) {
        case 'client_payment':
            return route('payments.show', row.recordId);
        case 'rental_payment':
            return route('rental-payments.show', row.recordId);
        case 'landlord_rent':
            return route('head-leases.show', row.parentId);
        case 'maintenance':
            return route('maintenance-bills.voucher', row.recordId);
        case 'maintenance_contract':
            return route('amcs.contract', row.parentId);
        case 'salary':
            return route('staff.show', row.parentId);
        case 'other_payment':
            return route('properties.payments', { property: row.parentId, tab: 'out' });
        case 'property_income':
            return route('properties.payments', row.parentId);
        case 'commission':
        case 'deposit':
        case 'extra_income':
        case 'extra_paid_out':
            return route(CASH_CATEGORIES[row.category].routeName);
        default:
            return route('rentals.show', row.recordId);
    }
}

const STANDING_TONES = { paid_up: 'success', due: 'warning', overdue: 'danger' };
const STANDING_ICONS = { paid_up: CircleCheckIcon, due: ClockIcon, overdue: CircleAlertIcon };

/**
 * Where a tenant's rent stands: paid up, due (within the grace days) or overdue.
 */
export function RentStandingBadge({ standing }) {
    const { t } = useTranslation();

    return (
        <ToneBadge tone={STANDING_TONES[standing]} icon={STANDING_ICONS[standing]}>
            {t(`finance.rentals.standing.${standing}`)}
        </ToneBadge>
    );
}

/**
 * Active until the rental is ended.
 */
export function RentalStatusBadge({ status }) {
    const { t } = useTranslation();

    return <ToneBadge tone={status === 'active' ? 'success' : 'muted'}>{t(`finance.rentals.status.${status}`)}</ToneBadge>;
}

export function ReceiptStatusBadge({ status }) {
    const { t } = useTranslation();

    return (
        <ToneBadge tone={status === 'void' ? 'muted' : 'success'} icon={status === 'void' ? BanIcon : CircleCheckIcon}>
            {t(`finance.receipts.status.${status}`)}
        </ToneBadge>
    );
}

const OTHER_PAYMENT_TONES = { pending: 'warning', paid: 'success', cancelled: 'muted' };
const OTHER_PAYMENT_ICONS = { pending: ClockIcon, paid: CircleCheckIcon, cancelled: BanIcon };

/**
 * Where a one-off payment stands: to pay (overdue once its day has
 * passed), paid or cancelled.
 */
export function OtherPaymentStatusBadge({ status, isOverdue = false }) {
    const { t } = useTranslation();

    if (isOverdue) {
        return (
            <ToneBadge tone="danger" icon={CircleAlertIcon}>
                {t('finance.otherPayments.status.overdue')}
            </ToneBadge>
        );
    }

    return (
        <ToneBadge tone={OTHER_PAYMENT_TONES[status]} icon={OTHER_PAYMENT_ICONS[status]}>
            {t(`finance.otherPayments.status.${status}`)}
        </ToneBadge>
    );
}

const PROPERTY_INCOME_TONES = { received: 'success', cancelled: 'muted' };
const PROPERTY_INCOME_ICONS = { received: CircleCheckIcon, cancelled: BanIcon };

/**
 * A property's income is received, or cancelled when added by mistake.
 */
export function PropertyIncomeStatusBadge({ status }) {
    const { t } = useTranslation();

    return (
        <ToneBadge tone={PROPERTY_INCOME_TONES[status]} icon={PROPERTY_INCOME_ICONS[status]}>
            {t(`finance.propertyIncome.status.${status}`)}
        </ToneBadge>
    );
}

/**
 * Extra income is received, or cancelled when added by mistake.
 */
export function ExtraIncomeStatusBadge({ status }) {
    const { t } = useTranslation();

    return (
        <ToneBadge tone={status === 'received' ? 'success' : 'muted'} icon={status === 'received' ? CircleCheckIcon : BanIcon}>
            {t(`finance.extraIncome.status.${status}`)}
        </ToneBadge>
    );
}

export function BillStatusBadge({ isPaid }) {
    const { t } = useTranslation();

    return (
        <ToneBadge tone={isPaid ? 'success' : 'warning'} icon={isPaid ? CircleCheckIcon : HandCoinsIcon}>
            {t(`finance.bills.status.${isPaid ? 'paid' : 'unpaid'}`)}
        </ToneBadge>
    );
}

/**
 * The units a rental holds: "Rooms 101, 102 · Shop G-01".
 */
export function useRentalPlace() {
    const { t } = useTranslation();

    return (rental) =>
        ['rooms', 'apartments', 'shops']
            .filter((kind) => rental[kind]?.length > 0)
            .map((kind) => t(`finance.rentals.places.${kind}`, { count: rental[kind].length, units: rental[kind].map((unit) => unit.number).join(', ') }))
            .join(' · ') || '—';
}

/**
 * Under the standing badge: what is owed and for how long, or how far
 * the rent is paid.
 */
export function StandingDetail({ standing, currency, className }) {
    const { t, formatMoney, formatDate } = useTranslation();

    let text = t('finance.rentals.notPaidYet');

    if (standing.arrears > 0) {
        text = standing.overdueDays > 0 ? t('finance.rentals.owesFor', { amount: formatMoney(standing.arrears, currency), count: standing.overdueDays }) : t('finance.rentals.owes', { amount: formatMoney(standing.arrears, currency) });
    } else if (standing.paidThrough) {
        text = t('finance.rentals.paidThrough', { date: formatDate(standing.paidThrough) });
    }

    return <span className={cn('text-xs', standing.standing === 'overdue' ? 'text-destructive' : 'text-muted-foreground', className)}>{text}</span>;
}
