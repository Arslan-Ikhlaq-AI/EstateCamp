import { STATUS_COLOR_VARIANTS } from '@/Components/MaintenanceBadges';
import { Badge } from '@/components/ui/badge';
import { useTranslation } from '@/hooks/use-translation';
import {
    BanknoteIcon,
    Building2Icon,
    CircleAlertIcon,
    CircleCheckIcon,
    CircleSlashIcon,
    ClockIcon,
    HandCoinsIcon,
    LandmarkIcon,
    SendIcon,
    Undo2Icon,
    UndoIcon,
    UserIcon,
    UserRoundCheckIcon,
} from 'lucide-react';

/**
 * Badge colours by meaning, so every leasing status reads the same way:
 * green is settled or running, amber needs attention, red has gone wrong,
 * grey is finished or not started.
 */
const VARIANTS = {
    success: 'success',
    warning: 'warning',
    danger: 'destructive',
    info: 'secondary',
    muted: 'outline',
    primary: 'info',
};

export function ToneBadge({ tone = 'muted', icon: Icon, children }) {
    return (
        <Badge variant={VARIANTS[tone]}>
            {Icon ? (
                <Icon data-icon="inline-start" />
            ) : (
                <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
            )}
            {children}
        </Badge>
    );
}

const LEASE_TONES = { draft: 'muted', active: 'success', expired: 'info', terminated: 'danger' };
const CONTRACT_TONES = { draft: 'muted', active: 'success', ended: 'info', terminated: 'danger' };
const INVOICE_TONES = { issued: 'primary', partially_paid: 'warning', paid: 'success', void: 'muted' };
const PAYMENT_TONES = { pending: 'warning', cleared: 'success', bounced: 'danger' };
const CHEQUE_TONES = { pending: 'warning', received: 'primary', deposited: 'info', cleared: 'success', bounced: 'danger', cancelled: 'muted' };
const CHEQUE_ICONS = { pending: ClockIcon, received: HandCoinsIcon, deposited: LandmarkIcon, cleared: CircleCheckIcon, bounced: Undo2Icon, cancelled: CircleSlashIcon };

/**
 * The status each stage is shown as, as the server's Cheque::SHOWN_AS: a
 * client's cheque is not collected, then collected, then submitted (at
 * the bank), until it is approved (cleared), bounced or cancelled. A cheque
 * handed over to a landlord reads as pending and one handed back as
 * cancelled.
 */
const SHOWN_AS = {
    pending: 'pending',
    received: 'received',
    issued: 'pending',
    deposited: 'deposited',
    cleared: 'cleared',
    bounced: 'bounced',
    returned: 'cancelled',
    cancelled: 'cancelled',
};

export const shownChequeStatus = (stage) => SHOWN_AS[stage] ?? stage;

/**
 * An icon for each stage a cheque status can belong to.
 */
export const CHEQUE_STAGE_ICONS = {
    pending: ClockIcon,
    received: HandCoinsIcon,
    issued: SendIcon,
    deposited: LandmarkIcon,
    cleared: CircleCheckIcon,
    bounced: Undo2Icon,
    returned: UndoIcon,
    cancelled: CircleSlashIcon,
};

export function LeaseStatusBadge({ status }) {
    const { t } = useTranslation();

    return <ToneBadge tone={LEASE_TONES[status]}>{t(`leasing.status.lease.${status}`)}</ToneBadge>;
}

export function ContractStatusBadge({ status }) {
    const { t } = useTranslation();

    return <ToneBadge tone={CONTRACT_TONES[status]}>{t(`leasing.status.contract.${status}`)}</ToneBadge>;
}

/**
 * An unpaid invoice past its due date shows as overdue.
 */
export function InvoiceStatusBadge({ status, isOverdue = false }) {
    const { t } = useTranslation();

    if (isOverdue && status !== 'paid' && status !== 'void') {
        return (
            <ToneBadge tone="danger" icon={CircleAlertIcon}>
                {t('leasing.status.invoice.overdue')}
            </ToneBadge>
        );
    }

    return <ToneBadge tone={INVOICE_TONES[status]}>{t(`leasing.status.invoice.${status}`)}</ToneBadge>;
}

export function PaymentStatusBadge({ status }) {
    const { t } = useTranslation();

    return <ToneBadge tone={PAYMENT_TONES[status]}>{t(`leasing.status.payment.${status}`)}</ToneBadge>;
}

/**
 * A cheque status's name as the company typed it, translated when it is
 * one of the starter statuses. A status of a step that is not shown (in
 * hand, handed over, at the bank, handed back) reads as the status it is
 * shown as: pending or cancelled.
 */
export function useChequeStatusName() {
    const { t, tOr } = useTranslation();

    return (status, direction = null) => {
        const shown = shownChequeStatus(status.stage);

        if (direction === 'issued' && OUTGOING_STAGES.includes(shown)) {
            return t(`leasing.cheques.status.out.${shown}`);
        }

        return shown === status.stage ? tOr(`leasing.cheques.statusNames.${status.slug}`, status.name) : t(`leasing.cheques.status.${shown}`);
    };
}

const SETTLEMENT_ICONS = { cash: BanknoteIcon, bank_transfer: LandmarkIcon };

/**
 * A client contract cheque settled by cash or bank transfer instead of
 * being cashed: how it was settled, and where the cheque is now, kept in
 * the office (still to give back) or given back to the client.
 */
export function ChequeSettlementBadges({ settlement }) {
    const { t } = useTranslation();
    const inOffice = settlement.custody === 'office';

    return (
        <span className="inline-flex flex-wrap items-center gap-1">
            <ToneBadge tone="success" icon={SETTLEMENT_ICONS[settlement.by]}>
                {t(`leasing.cheques.settleOtherwise.by.${settlement.by}`)}
            </ToneBadge>
            <ToneBadge tone={inOffice ? 'warning' : 'muted'} icon={inOffice ? Building2Icon : UserRoundCheckIcon}>
                {t(`leasing.cheques.settleOtherwise.custody.${settlement.custody}`)}
            </ToneBadge>
        </span>
    );
}

/**
 * The only statuses a cheque the company pays out (to a landlord or a
 * contractor) can be given: paid out, bounced or cancelled, always under
 * those names. Until then it is to pay. Only a paid-out one counts as
 * money out.
 */
export const OUTGOING_STAGES = ['cleared', 'bounced', 'cancelled'];

/**
 * The statuses a cheque can be given: for one the company pays out, the
 * first of the company's statuses for paid out, bounced and cancelled;
 * for a client's, all of them.
 */
export function statusesFor(direction, statuses) {
    if (direction !== 'issued') {
        return statuses;
    }

    return OUTGOING_STAGES.map((stage) => statuses.find((status) => status.stage === stage)).filter(Boolean);
}

/**
 * One of the company's cheque statuses, in the colour chosen for it, with
 * its stage's icon; one of a step that is not shown reads as the status
 * it is shown as.
 */
export function ChequeNamedStatusBadge({ status, direction = null, settledBy = null }) {
    const { t } = useTranslation();
    const statusName = useChequeStatusName();
    const shown = shownChequeStatus(status.stage);

    if (settledBy && status.stage === 'returned') {
        return (
            <ToneBadge tone="success" icon={SETTLEMENT_ICONS[settledBy]}>
                {t(`leasing.cheques.settleOtherwise.by.${settledBy}`)}
            </ToneBadge>
        );
    }

    if (shown !== status.stage || (direction === 'issued' && OUTGOING_STAGES.includes(shown))) {
        return (
            <ToneBadge tone={CHEQUE_TONES[shown]} icon={CHEQUE_ICONS[shown]}>
                {statusName(status, direction)}
            </ToneBadge>
        );
    }

    const Icon = CHEQUE_STAGE_ICONS[status.stage] ?? ClockIcon;

    return (
        <Badge variant={STATUS_COLOR_VARIANTS[status.color] ?? 'secondary'}>
            <Icon data-icon="inline-start" />
            {statusName(status)}
        </Badge>
    );
}

/**
 * A cheque's status: not collected from the client (pending, for one to a
 * landlord), overdue to collect (or to pay) once its date has passed,
 * collected, submitted, approved, bounced or cancelled. A collected, submitted,
 * approved, bounced or cancelled one takes the company's name for its status.
 */
export function ChequeStatusBadge({ status, direction, isOverdue = false, chequeStatus = null, settlement = null }) {
    const { t } = useTranslation();
    const shown = shownChequeStatus(status);

    if (settlement) {
        return <ChequeSettlementBadges settlement={settlement} />;
    }

    if (direction === 'issued' && OUTGOING_STAGES.includes(shown)) {
        return (
            <ToneBadge tone={CHEQUE_TONES[shown]} icon={CHEQUE_ICONS[shown]}>
                {t(`leasing.cheques.status.out.${shown}`)}
            </ToneBadge>
        );
    }

    if (shown === 'pending') {
        return isOverdue ? (
            <ToneBadge tone="danger" icon={CircleAlertIcon}>
                {t(`leasing.cheques.status.overdue_${direction}`)}
            </ToneBadge>
        ) : (
            <ToneBadge tone={CHEQUE_TONES.pending} icon={CHEQUE_ICONS.pending}>
                {t(`leasing.cheques.status.pending_${direction}`)}
            </ToneBadge>
        );
    }

    return <ChequeShownStatusBadge shown={shown} chequeStatus={chequeStatus} />;
}

/**
 * A collected, approved, bounced or cancelled cheque status: the
 * company's name for it when it belongs to that status, otherwise the
 * plain one.
 */
function ChequeShownStatusBadge({ shown, chequeStatus }) {
    const { t } = useTranslation();

    if (chequeStatus?.stage === shown) {
        return <ChequeNamedStatusBadge status={chequeStatus} />;
    }

    return (
        <ToneBadge tone={CHEQUE_TONES[shown]} icon={CHEQUE_ICONS[shown]}>
            {t(`leasing.cheques.status.${shown}`)}
        </ToneBadge>
    );
}

export function ClientStatusBadge({ status }) {
    const { t } = useTranslation();

    return <ToneBadge tone={status === 'active' ? 'success' : 'muted'}>{t(`leasing.status.client.${status}`)}</ToneBadge>;
}

/**
 * Company or individual, for clients and landlords.
 */
export function PartyTypeBadge({ type }) {
    const { t } = useTranslation();
    const Icon = type === 'individual' ? UserIcon : Building2Icon;

    return (
        <Badge variant="secondary">
            <Icon data-icon="inline-start" />
            {t(`leasing.partyTypes.${type}`)}
        </Badge>
    );
}
