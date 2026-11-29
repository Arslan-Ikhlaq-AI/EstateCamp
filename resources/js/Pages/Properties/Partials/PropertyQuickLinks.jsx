import { buttonVariants } from '@/components/ui/button';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { FileSignatureIcon, LayoutPanelLeftIcon, WalletIcon } from 'lucide-react';

/**
 * The pages a property is run from day to day, in the order they are used,
 * with the permission each one needs.
 */
const QUICK_LINKS = [
    {
        key: 'allocation',
        routeName: 'properties.allocation',
        icon: LayoutPanelLeftIcon,
        permission: 'properties.view',
        tone: 'bg-brand-cyan/12 text-brand-ink group-hover/link:bg-brand-cyan group-hover/link:text-white',
    },
    {
        key: 'tenantContracts',
        routeName: 'properties.tenant-contracts',
        icon: FileSignatureIcon,
        permission: 'contracts.view',
        tone: 'bg-primary/8 text-primary group-hover/link:bg-primary group-hover/link:text-primary-foreground dark:bg-white/10 dark:text-foreground',
    },
    {
        key: 'payments',
        routeName: 'properties.payments',
        icon: WalletIcon,
        permission: 'property_payments.view',
        tone: 'bg-gold/18 text-gold-ink group-hover/link:bg-gold group-hover/link:text-brand-navy',
    },
];

const GRID_COLUMNS = { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3' };

/**
 * One boxed icon button in the compact row.
 */
export const QUICK_LINK_BOX =
    'size-9 rounded-lg border border-border bg-surface text-brand-ink shadow-xs hover:border-brand-cyan/40 hover:bg-brand-cyan/[0.08] hover:text-brand-ink aria-expanded:border-brand-cyan/40 aria-expanded:bg-brand-cyan/[0.08] [&_svg:not([class*=size-])]:size-[1.125rem]';

/**
 * Links to a property's room allocation, tenant contracts and payments,
 * those the user may open.
 * `compact` shows a row of icons, each in its own box and named in a
 * tooltip, for table rows; otherwise the links share a bar equally, each
 * with a short label. `tiles` lays them out as separate soft buttons, each
 * with its own coloured icon, for the grid cards. `children` (such as the
 * "more" menu) join the end of the compact row; give them `QUICK_LINK_BOX`
 * to match.
 */
export default function PropertyQuickLinks({ property, compact = false, tiles = false, className, children }) {
    const { t } = useTranslation();
    const can = useCan();
    const links = QUICK_LINKS.filter((link) => can(link.permission));

    if (compact) {
        return (
            <div className={cn('inline-flex items-center gap-1.5', className)}>
                {links.map(({ key, routeName, icon: Icon }) => (
                    <Tooltip key={key}>
                        <TooltipTrigger
                            render={
                                <Link
                                    href={route(routeName, property.id)}
                                    aria-label={`${t(`properties.actions.${key}`)}: ${property.name}`}
                                    className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), QUICK_LINK_BOX)}
                                />
                            }
                        >
                            <Icon />
                        </TooltipTrigger>
                        <TooltipContent>{t(`properties.actions.${key}`)}</TooltipContent>
                    </Tooltip>
                ))}
                {children}
            </div>
        );
    }

    if (tiles) {
        return (
            <div className={cn('grid gap-2', GRID_COLUMNS[links.length], className)}>
                {links.map(({ key, routeName, icon: Icon, tone }) => (
                    <Link
                        key={key}
                        href={route(routeName, property.id)}
                        aria-label={`${t(`properties.actions.${key}`)}: ${property.name}`}
                        className="group/link flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl bg-muted/70 px-1.5 pt-2.5 pb-2 text-xs font-semibold text-foreground/85 ring-1 ring-transparent transition-[background-color,box-shadow,color] duration-200 outline-none hover:bg-card hover:text-foreground hover:shadow-(--card-shadow) hover:ring-border focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        <span
                            aria-hidden="true"
                            className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg transition-[background-color,color,scale] duration-200 group-hover/link:scale-105 motion-reduce:group-hover/link:scale-100 [&_svg]:size-4', tone)}
                        >
                            <Icon />
                        </span>
                        <span className="max-w-full truncate">{t(`properties.actions.short.${key}`)}</span>
                    </Link>
                ))}
            </div>
        );
    }

    return (
        <div className={cn('grid divide-x divide-border rtl:divide-x-reverse', GRID_COLUMNS[links.length], className)}>
            {links.map(({ key, routeName, icon: Icon }) => (
                <Link
                    key={key}
                    href={route(routeName, property.id)}
                    aria-label={`${t(`properties.actions.${key}`)}: ${property.name}`}
                    className={cn(
                        buttonVariants({ variant: 'ghost' }),
                        'h-11 min-w-0 gap-1.5 rounded-none px-2 text-[0.8125rem] font-semibold text-foreground/80 hover:bg-brand-cyan/[0.06] hover:text-foreground',
                    )}
                >
                    <Icon className="text-brand-ink" />
                    <span className="truncate">{t(`properties.actions.short.${key}`)}</span>
                </Link>
            ))}
        </div>
    );
}
