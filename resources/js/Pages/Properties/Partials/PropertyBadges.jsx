import { Badge } from '@/components/ui/badge';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import {
    CircleAlertIcon,
    FileCheckIcon,
    FileClockIcon,
    FileIcon,
    FileSignatureIcon,
    KeyRoundIcon,
    WrenchIcon,
} from 'lucide-react';

/**
 * Leases ending within this many days are flagged.
 */
export const LEASE_WARNING_DAYS = 90;

export function StatusBadge({ status }) {
    const { t } = useTranslation();

    if (status === 'under_maintenance') {
        return (
            <Badge variant="warning">
                <WrenchIcon data-icon="inline-start" />
                {t('properties.status.under_maintenance')}
            </Badge>
        );
    }

    if (status === 'inactive') {
        return (
            <Badge variant="outline">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-muted-foreground" />
                {t('status.inactive')}
            </Badge>
        );
    }

    return (
        <Badge variant="success">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
            {t('status.active')}
        </Badge>
    );
}

export function OwnershipBadge({ ownership }) {
    const { t } = useTranslation();

    if (!ownership) {
        return <Badge variant="outline">{t('properties.ownership.unknown')}</Badge>;
    }

    const Icon = ownership === 'leased' ? FileSignatureIcon : KeyRoundIcon;

    return (
        <Badge variant="outline">
            <Icon data-icon="inline-start" />
            {t(`properties.ownership.${ownership}`)}
        </Badge>
    );
}

/**
 * When the lease ends, flagged once it is close or past. Owned properties
 * read "Freehold".
 */
export function LeaseNote({ property, className }) {
    const { t, formatDate } = useTranslation();

    if (property.ownership !== 'leased') {
        return property.ownership === 'owned' ? (
            <span className={cn('text-xs text-muted-foreground', className)}>
                {t('properties.lease.freehold')}
            </span>
        ) : null;
    }

    if (!property.leaseEndsOn) {
        return null;
    }

    const days = property.leaseDaysLeft;

    if (days < 0) {
        return (
            <span className={cn('flex items-center gap-1 text-xs font-medium text-destructive', className)}>
                <CircleAlertIcon className="size-3.5" />
                {t('properties.lease.ended', { date: formatDate(property.leaseEndsOn) })}
            </span>
        );
    }

    if (days <= LEASE_WARNING_DAYS) {
        return (
            <span className={cn('flex items-center gap-1 text-xs font-medium text-warning', className)}>
                <CircleAlertIcon className="size-3.5" />
                {t('properties.lease.endsIn', { count: days })}
            </span>
        );
    }

    return (
        <span className={cn('text-xs text-muted-foreground', className)}>
            {t('properties.lease.until', { date: formatDate(property.leaseEndsOn) })}
        </span>
    );
}

/**
 * Most lines listed in the compliance tooltip before the rest are counted.
 */
const COMPLIANCE_TOOLTIP_LINES = 6;

/**
 * One line of the compliance tooltip: what it is and when it ended or ends.
 */
function complianceLine(t, formatDate, item, overdue) {
    const subject = {
        lease: () => (item.name ? t('properties.compliance.subjects.lease', { number: item.name }) : t('properties.compliance.subjects.leaseUnnumbered')),
        contract: () => t('properties.compliance.subjects.contract', { number: item.name, client: item.client ?? '' }),
        amc: () => t('properties.compliance.subjects.amc', { service: t(`permissions.pages.amc_${item.service}`), number: item.name }),
        document: () => item.name || t(`documentTypes.${item.type}`),
    }[item.kind]();
    const when = item.kind === 'document' ? (overdue ? 'documentExpired' : 'documentExpires') : overdue ? 'ended' : 'ends';

    return t(`properties.compliance.${when}`, { subject, date: formatDate(item.date) });
}

/**
 * Whether the property is up to date: its head lease, its clients'
 * contracts, its maintenance contracts and its documents. "Not up to date"
 * once any of them has ended without a renewal (or a document has expired),
 * "expiring" when one ends soon. The tooltip lists what each one is.
 */
export function ComplianceBadge({ compliance }) {
    const { t, formatDate } = useTranslation();
    const { overdue, expiring, documents } = compliance;

    let badge;

    if (overdue.length > 0) {
        badge = (
            <Badge variant="destructive">
                <FileClockIcon data-icon="inline-start" />
                {t('properties.compliance.notUpToDate', { count: overdue.length })}
            </Badge>
        );
    } else if (expiring.length > 0) {
        badge = (
            <Badge variant="warning">
                <FileClockIcon data-icon="inline-start" />
                {t('properties.compliance.expiring', { count: expiring.length })}
            </Badge>
        );
    } else if (documents > 0) {
        badge = (
            <Badge variant="success">
                <FileCheckIcon data-icon="inline-start" />
                {t('properties.compliance.valid')}
            </Badge>
        );
    } else {
        return (
            <Badge variant="outline">
                <FileIcon data-icon="inline-start" />
                {t('properties.compliance.none')}
            </Badge>
        );
    }

    const lines = [...overdue.map((item) => [item, true]), ...expiring.map((item) => [item, false])];

    return (
        <Tooltip>
            <TooltipTrigger render={<span className="inline-flex" />}>{badge}</TooltipTrigger>
            <TooltipContent className="block max-w-sm">
                {lines.length > 0 && (
                    <ul className="mb-1.5 flex flex-col gap-1">
                        {lines.slice(0, COMPLIANCE_TOOLTIP_LINES).map(([item, overdueItem], index) => (
                            <li key={index} className="flex items-start gap-2">
                                <span aria-hidden="true" className={cn('mt-1 size-1.5 shrink-0 rounded-full', overdueItem ? 'bg-destructive' : 'bg-warning')} />
                                <span dir="auto">{complianceLine(t, formatDate, item, overdueItem)}</span>
                            </li>
                        ))}
                        {lines.length > COMPLIANCE_TOOLTIP_LINES && (
                            <li className="ps-3.5 opacity-75">{t('properties.compliance.more', { count: lines.length - COMPLIANCE_TOOLTIP_LINES })}</li>
                        )}
                    </ul>
                )}
                <span className="opacity-75">{t('properties.compliance.onFile', { count: documents })}</span>
            </TooltipContent>
        </Tooltip>
    );
}
