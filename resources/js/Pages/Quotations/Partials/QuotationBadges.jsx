import { Badge } from '@/components/ui/badge';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Building2Icon, CircleCheckIcon, CircleXIcon, EyeIcon, FilePenIcon, HourglassIcon, LandmarkIcon, MegaphoneIcon, SendIcon } from 'lucide-react';

/**
 * The three kinds of quotation: each one's icon, its tint on a soft tile
 * and on the brand gradient (as StatCard tones), and its chart colour.
 */
export const QUOTATION_TYPES = {
    landlord: { icon: LandmarkIcon, soft: 'bg-gold/20 text-gold-ink', solid: 'from-brand-sun to-gold text-brand-navy shadow-gold/35', tone: 'gold' },
    client: { icon: Building2Icon, soft: 'bg-brand-cyan/12 text-brand-ink', solid: 'from-brand-cyan to-brand-navy text-white shadow-brand-cyan/30', tone: 'primary' },
    marketing: { icon: MegaphoneIcon, soft: 'bg-violet-500/12 text-violet-600 dark:text-violet-400', solid: 'from-violet-400 to-violet-600 text-white shadow-violet-500/30', tone: 'violet' },
};

export const QUOTATION_STATUSES = {
    draft: { icon: FilePenIcon, variant: 'secondary', dot: 'bg-muted-foreground/50' },
    sent: { icon: SendIcon, variant: 'info', dot: 'bg-chart-4' },
    viewed: { icon: EyeIcon, variant: 'info', dot: 'bg-brand-cyan' },
    accepted: { icon: CircleCheckIcon, variant: 'success', dot: 'bg-success' },
    declined: { icon: CircleXIcon, variant: 'destructive', dot: 'bg-destructive' },
    expired: { icon: HourglassIcon, variant: 'warning', dot: 'bg-warning' },
};

export function QuotationStatusBadge({ status, className }) {
    const { t } = useTranslation();
    const { icon: Icon, variant } = QUOTATION_STATUSES[status];

    return (
        <Badge variant={variant} className={className}>
            <Icon data-icon="inline-start" />
            {t(`quotations.status.${status}`)}
        </Badge>
    );
}

/** The kind of quotation on a soft tile, with its name when `withLabel`. */
export function QuotationTypeTag({ type, withLabel = true, className }) {
    const { t } = useTranslation();
    const { icon: Icon, soft } = QUOTATION_TYPES[type];

    return (
        <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground', className)}>
            <span className={cn('flex size-5 items-center justify-center rounded-md', soft)}>
                <Icon className="size-3" />
            </span>
            {withLabel && t(`quotations.types.${type}.short`)}
        </span>
    );
}
