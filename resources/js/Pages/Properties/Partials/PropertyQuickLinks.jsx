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
        tone: 'bg-sky-50 text-sky-600 ring-1 ring-sky-500/20 group-hover/link:bg-sky-500 group-hover/link:text-white group-hover/link:ring-sky-500 dark:bg-brand-cyan/10 dark:text-brand-cyan',
        box: 'border-sky-200/80 bg-sky-50 text-sky-600 hover:border-sky-500 hover:bg-sky-500 hover:text-white dark:border-brand-cyan/20 dark:bg-brand-cyan/10 dark:text-brand-cyan',
    },
    {
        key: 'tenantContracts',
        routeName: 'properties.tenant-contracts',
        icon: FileSignatureIcon,
        permission: 'contracts.view',
        tone: 'bg-blue-50 text-brand-royal ring-1 ring-brand-blue/15 group-hover/link:bg-brand-royal group-hover/link:text-white group-hover/link:ring-brand-royal dark:bg-white/10 dark:text-foreground',
        box: 'border-blue-200/80 bg-blue-50 text-brand-royal hover:border-brand-royal hover:bg-brand-royal hover:text-white dark:border-white/15 dark:bg-white/10 dark:text-foreground',
    },
    {
        key: 'payments',
        routeName: 'properties.payments',
        icon: WalletIcon,
        permission: 'property_payments.view',
        tone: 'bg-amber-50 text-amber-600 ring-1 ring-amber-500/20 group-hover/link:bg-amber-500 group-hover/link:text-white group-hover/link:ring-amber-500 dark:bg-amber-400/10 dark:text-amber-300',
        box: 'border-amber-200/80 bg-amber-50 text-amber-600 hover:border-amber-500 hover:bg-amber-500 hover:text-white dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-300',
    },
];

const GRID_COLUMNS = { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3' };

/**
 * One boxed icon button in the compact row.
 */
export const QUICK_LINK_BOX =
    'size-9 rounded-xl border border-slate-200 bg-card text-slate-600 shadow-[0_1px_2px_rgb(11_26_92/0.06)] hover:border-brand-blue/30 hover:bg-blue-50 hover:text-brand-royal aria-expanded:border-brand-blue/30 aria-expanded:bg-blue-50 aria-expanded:text-brand-royal dark:border-border dark:text-muted-foreground [&_svg:not([class*=size-])]:size-[1.125rem]';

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
                {links.map(({ key, routeName, icon: Icon, box }) => (
                    <Tooltip key={key}>
                        <TooltipTrigger
                            render={
                                <Link
                                    href={route(routeName, property.id)}
                                    aria-label={`${t(`properties.actions.${key}`)}: ${property.name}`}
                                    className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), QUICK_LINK_BOX, box)}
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
            <div className={cn('flex gap-1.5', className)}>
                {links.map(({ key, routeName, icon: Icon, tone }) => (
                    <Link
                        key={key}
                        href={route(routeName, property.id)}
                        aria-label={`${t(`properties.actions.${key}`)}: ${property.name}`}
                        className="group/link flex h-10 min-w-0 flex-auto items-center justify-center gap-1.5 rounded-xl bg-card px-2 text-xs font-semibold text-slate-700 shadow-[0_1px_2px_rgb(11_26_92/0.05)] ring-1 ring-slate-200/80 transition-[background-color,box-shadow,color] duration-200 outline-none hover:text-heading hover:shadow-[0_10px_22px_-14px_rgb(30_64_175/0.4)] hover:ring-brand-blue/25 focus-visible:ring-2 focus-visible:ring-ring dark:text-foreground/85 dark:ring-border"
                    >
                        <span
                            aria-hidden="true"
                            className={cn('flex size-5 shrink-0 items-center justify-center rounded-md transition-[background-color,color,scale] duration-200 group-hover/link:scale-105 motion-reduce:group-hover/link:scale-100 [&_svg]:size-3', tone)}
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
