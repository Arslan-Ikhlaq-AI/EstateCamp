import { amcNavTitle } from '@/Components/AmcBadges';
import { describeNotification, NOTIFICATION_ICONS } from '@/Components/NotificationItem';
import { useTranslation } from '@/hooks/use-translation';
import { usePage } from '@inertiajs/react';
import { BanknoteArrowDownIcon, BanknoteArrowUpIcon, FileSignatureIcon, LandmarkIcon, TicketXIcon, WrenchIcon } from 'lucide-react';

const SEVERITIES = ['critical', 'warning', 'info'];

const CONTRACT_ICONS = { contract: FileSignatureIcon, lease: LandmarkIcon, amc: WrenchIcon };

/** What to do about each kind of notification; cheques and contracts come with their own. */
const NOTIFICATION_ACTIONS = {
    document_expiring: 'renew_document',
    document_expired: 'renew_document',
    staff_document_expiring: 'renew_document',
    staff_document_expired: 'renew_document',
    license_expiring: 'renew_licence',
    license_expired: 'renew_licence',
    certificate_expiring: 'renew_certificate',
    certificate_expired: 'renew_certificate',
    visit_due: 'confirm_visit',
    visit_overdue: 'call_contractor',
    leave_requested: 'decide_leave',
    leave_approved: 'see_decision',
    leave_rejected: 'see_decision',
    room_maintenance: 'finish_repair',
    support_answered: 'read_answer',
    support_waiting: 'reply_ticket',
};

/** Notifications the first two columns already show in their own way. */
const isInOtherColumns = ({ type }) => type.startsWith('cheque_') || type.startsWith('lease_');

/**
 * Everything on the dashboard's "Needs attention" section, worded for the
 * active language: the cheques and the contracts from the server
 * (`attention`, null for a list the user may not open), then the rest of
 * the notifications. Each column has its items, the most urgent first, and
 * its `counts` by severity; `counts` and `total` add up the columns.
 */
export function useAttention(attention) {
    const { t } = useTranslation();
    const notifications = usePage().props.notifications ?? [];

    const chequeTiming = ({ days, isBounced }) => {
        if (isBounced) {
            return days === 0 ? t('alerts.bouncedToday') : t('alerts.bouncedAgo', { count: Math.abs(days) });
        }

        if (days === 0) {
            return t('dashboard.attention.timing.today');
        }

        return days < 0 ? t('dashboard.attention.timing.late', { count: Math.abs(days) }) : t('dashboard.attention.timing.in', { count: days });
    };

    const contractTiming = ({ days }) => {
        if (days === 0) {
            return t('dashboard.attention.timing.endsToday');
        }

        return days < 0 ? t('alerts.endedAgo', { count: Math.abs(days) }) : t('alerts.endsIn', { count: days });
    };

    const cheque = (item) => ({
        ...item,
        icon: item.isBounced ? TicketXIcon : item.direction === 'received' ? BanknoteArrowDownIcon : BanknoteArrowUpIcon,
        title: item.number
            ? t('dashboard.attention.cheques.numbered', { number: item.number })
            : t('dashboard.attention.cheques.unnumbered', { sequence: item.sequence }),
        details: [item.party, item.agreement],
        timing: chequeTiming(item),
    });

    const contract = (item) => ({
        ...item,
        icon: CONTRACT_ICONS[item.kind],
        title: item.kind === 'contract' ? item.party : item.kind === 'lease' ? item.properties.join(', ') : t(amcNavTitle(item.service)),
        details: [t(`dashboard.attention.contracts.kinds.${item.kind}`), item.kind === 'contract' ? item.properties.join(', ') : item.kind === 'amc' ? item.properties[0] : item.party],
        timing: contractTiming(item),
    });

    const other = (notification) => {
        const { heading, details, timing } = describeNotification(notification, t);

        return {
            id: notification.id,
            url: notification.url,
            severity: notification.severity,
            action: NOTIFICATION_ACTIONS[notification.type],
            icon: NOTIFICATION_ICONS[notification.type],
            title: heading,
            details: details.filter((detail) => detail !== timing),
            timing,
        };
    };

    const others = notifications.filter((notification) => !isInOtherColumns(notification));
    const columns = [
        attention?.cheques && { key: 'cheques', counts: attention.cheques.counts, items: attention.cheques.items.map(cheque) },
        attention?.contracts && { key: 'contracts', counts: attention.contracts.counts, items: attention.contracts.items.map(contract) },
        {
            key: 'others',
            counts: Object.fromEntries(SEVERITIES.map((severity) => [severity, others.filter((notification) => notification.severity === severity).length])),
            items: others.map(other),
        },
    ]
        .filter(Boolean)
        .map((column) => ({ ...column, total: SEVERITIES.reduce((sum, severity) => sum + column.counts[severity], 0) }));

    return {
        columns,
        counts: Object.fromEntries(SEVERITIES.map((severity) => [severity, columns.reduce((sum, column) => sum + column.counts[severity], 0)])),
        total: columns.reduce((sum, column) => sum + column.total, 0),
    };
}
