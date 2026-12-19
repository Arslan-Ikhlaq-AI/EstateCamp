import { amcNavTitle } from '@/Components/AmcBadges';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import {
    BadgeAlertIcon,
    CalendarCheckIcon,
    CalendarClockIcon,
    CalendarX2Icon,
    CalendarXIcon,
    FileClockIcon,
    FileWarningIcon,
    HandCoinsIcon,
    HeadsetIcon,
    IdCardIcon,
    LandmarkIcon,
    MessageSquareReplyIcon,
    PenLineIcon,
    PlaneIcon,
    ShieldAlertIcon,
    SirenIcon,
    TicketXIcon,
    WalletCardsIcon,
    WrenchIcon,
} from 'lucide-react';

export const NOTIFICATION_ICONS = {
    document_expiring: FileClockIcon,
    document_expired: FileWarningIcon,
    lease_ending: CalendarClockIcon,
    lease_ended: CalendarX2Icon,
    room_maintenance: WrenchIcon,
    license_expiring: BadgeAlertIcon,
    license_expired: BadgeAlertIcon,
    cheque_bounced: TicketXIcon,
    cheque_deposit_due: LandmarkIcon,
    cheque_to_collect: HandCoinsIcon,
    cheque_to_write: PenLineIcon,
    cheque_clearing: WalletCardsIcon,
    certificate_expiring: ShieldAlertIcon,
    certificate_expired: ShieldAlertIcon,
    staff_document_expiring: IdCardIcon,
    staff_document_expired: IdCardIcon,
    visit_due: SirenIcon,
    visit_overdue: SirenIcon,
    leave_requested: PlaneIcon,
    leave_approved: CalendarCheckIcon,
    leave_rejected: CalendarXIcon,
    support_answered: MessageSquareReplyIcon,
    support_waiting: HeadsetIcon,
};

const CHEQUE_HEADINGS = {
    cheque_bounced: 'alerts.chequeBounced',
    cheque_deposit_due: 'alerts.chequeDeposit',
    cheque_to_collect: 'alerts.chequeToCollect',
    cheque_to_write: 'alerts.chequeToWrite',
    cheque_clearing: 'alerts.chequeClearing',
};

const TONES = {
    critical: 'bg-red-50 text-red-600 ring-red-500/15 dark:bg-red-400/10 dark:text-red-300 dark:ring-red-400/20',
    warning: 'bg-amber-50 text-amber-600 ring-amber-500/20 dark:bg-amber-400/10 dark:text-amber-300 dark:ring-amber-400/20',
    info: 'bg-blue-50 text-brand-royal ring-brand-blue/15 dark:bg-brand-cyan/10 dark:text-brand-cyan dark:ring-brand-cyan/20',
};

/**
 * Words a notification from the server for the active language. `timing` is
 * the one of its details that says when, for those that have one.
 *
 * @return {{heading: string, details: string[], timing?: string}}
 */
export function describeNotification(notification, t) {
    const { heading, details, timingAt } = describe(notification, t);

    return { heading, details, timing: timingAt === undefined ? undefined : details[timingAt] };
}

function describe({ type, title, subject, service, documentType, days, length }, t) {
    const timing = (pastKey, futureKey) => {
        if (days === 0) {
            return t('alerts.expiresToday');
        }

        return days < 0
            ? t(pastKey, { count: Math.abs(days) })
            : t(futureKey, { count: days });
    };

    switch (type) {
        case 'document_expiring':
        case 'document_expired':
            return {
                heading: title || t(`documentTypes.${documentType}`),
                details: [timing('alerts.expiredAgo', 'alerts.expiresIn'), subject],
                timingAt: 0,
            };
        case 'lease_ending':
        case 'lease_ended':
            return {
                heading: t('alerts.leaseEnding', { title }),
                details: [timing('alerts.endedAgo', 'alerts.endsIn'), subject],
                timingAt: 0,
            };
        case 'license_expiring':
        case 'license_expired':
            return {
                heading: t('alerts.license', { title }),
                details: [timing('alerts.expiredAgo', 'alerts.expiresIn'), subject],
                timingAt: 0,
            };
        case 'certificate_expiring':
        case 'certificate_expired':
            return {
                heading: t('alerts.certificate', { service: t(amcNavTitle(service)), title }),
                details: [timing('alerts.expiredAgo', 'alerts.expiresIn'), subject],
                timingAt: 0,
            };
        case 'staff_document_expiring':
        case 'staff_document_expired':
            return {
                heading: t('alerts.staffDocument', { document: t(`staff.documents.${subject}`), name: title }),
                details: [timing('alerts.expiredAgo', 'alerts.expiresIn')],
                timingAt: 0,
            };
        case 'cheque_bounced':
            return {
                heading: t(CHEQUE_HEADINGS[type], { title }),
                details: [days === 0 ? t('alerts.bouncedToday') : t('alerts.bouncedAgo', { count: Math.abs(days) }), subject],
            };
        case 'cheque_deposit_due':
        case 'cheque_to_collect':
        case 'cheque_to_write':
        case 'cheque_clearing':
            return {
                heading: t(CHEQUE_HEADINGS[type], { title }),
                details: [days === 0 ? t('alerts.dueToday') : days < 0 ? t('alerts.dueAgo', { count: Math.abs(days) }) : t('alerts.dueIn', { count: days }), subject],
            };
        case 'visit_due':
        case 'visit_overdue':
            return {
                heading: t('alerts.visit', { service: t(amcNavTitle(service)), title }),
                details: [
                    days === 0 ? t('alerts.visitToday') : days < 0 ? t('alerts.visitOverdue', { count: Math.abs(days) }) : t('alerts.visitIn', { count: days }),
                    subject,
                ],
                timingAt: 0,
            };
        case 'leave_requested':
            return {
                heading: t('alerts.leaveRequested', { name: title }),
                details: [
                    t(`staff.leave.types.${subject}`),
                    days === 0 ? t('alerts.startsToday') : days < 0 ? t('alerts.startedAgo', { count: Math.abs(days) }) : t('alerts.startsIn', { count: days }),
                    t('staff.leave.days', { count: length }),
                ],
                timingAt: 1,
            };
        case 'leave_approved':
        case 'leave_rejected':
            return {
                heading: t(type === 'leave_approved' ? 'alerts.leaveApproved' : 'alerts.leaveRejected'),
                details: [t(`staff.leave.types.${title}`), subject && t(`staff.leave.pay.${subject}Leave`), t('staff.leave.days', { count: length })],
            };
        case 'support_answered':
            return { heading: t('alerts.supportAnswered', { title }), details: [subject] };
        case 'support_waiting':
            return { heading: t('alerts.supportWaiting', { count: length }), details: [t('nav.supportTickets')] };
        default:
            return {
                heading: t('alerts.roomMaintenance', { title }),
                details: [subject],
            };
    }
}

export default function NotificationItem({ notification, className }) {
    const { t } = useTranslation();
    const Icon = NOTIFICATION_ICONS[notification.type] ?? WrenchIcon;
    const { heading, details } = describeNotification(notification, t);

    return (
        <div className={cn('flex min-w-0 items-start gap-3', className)}>
            <span
                className={cn(
                    'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg ring-1',
                    TONES[notification.severity],
                )}
            >
                <Icon className="size-4" />
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-sm font-semibold text-heading">
                    {heading}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                    {details.filter(Boolean).join(' · ')}
                </span>
            </span>
        </div>
    );
}
