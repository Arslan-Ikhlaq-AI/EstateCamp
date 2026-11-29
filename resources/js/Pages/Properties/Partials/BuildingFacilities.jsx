import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { CookingPotIcon, ShowerHeadIcon, StethoscopeIcon, UserCogIcon } from 'lucide-react';
import { TONES } from './FormSteps';

/**
 * The shared rooms a property is counted with. They are numbers only; no
 * rooms are created for them.
 */
export const FACILITIES = [
    { key: 'medical_rooms', icon: StethoscopeIcon, tone: 'green' },
    { key: 'kitchens', icon: CookingPotIcon, tone: 'gold' },
    { key: 'washrooms', icon: ShowerHeadIcon, tone: 'brand' },
    { key: 'supervisor_rooms', icon: UserCogIcon, tone: 'navy' },
];

export function FacilityIcon({ facility, className, iconClassName = 'size-3.5' }) {
    return (
        <span className={cn('flex shrink-0 items-center justify-center rounded-md', TONES[facility.tone].tile, className)}>
            <facility.icon className={iconClassName} />
        </span>
    );
}

/**
 * The property's facility counts as tiles, a dash for any not entered.
 * `facilities` maps each facility key to its count; `className` can lay
 * the tiles out in more columns.
 */
export function FacilityCounts({ facilities, className }) {
    const { t, formatNumber } = useTranslation();

    return (
        <dl className={cn('grid grid-cols-2 gap-3', className)}>
            {FACILITIES.map((facility) => (
                <div key={facility.key} className="flex items-center gap-3 rounded-lg bg-muted/50 p-3 ring-1 ring-foreground/[0.06]">
                    <FacilityIcon facility={facility} className="size-9 rounded-lg" iconClassName="size-4.5" />
                    <div className="flex min-w-0 flex-col-reverse">
                        <dt className="truncate text-xs text-muted-foreground">{t(`propertyForm.facilities.${facility.key}`)}</dt>
                        <dd className="font-heading text-lg leading-tight font-bold tabular-nums">
                            {facilities[facility.key] === null ? '—' : formatNumber(facilities[facility.key])}
                        </dd>
                    </div>
                </div>
            ))}
        </dl>
    );
}
