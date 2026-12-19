import {
    Breadcrumb,
    BreadcrumbItem,
    BreadcrumbLink,
    BreadcrumbList,
    BreadcrumbPage,
    BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { useTranslation } from '@/hooks/use-translation';
import { currentPageIcon } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { HomeIcon } from 'lucide-react';
import { createContext, Fragment, useContext, useLayoutEffect, useState } from 'react';

const BreadcrumbContext = createContext({ crumbs: [], setCrumbs: () => {} });

/**
 * Holds the current page's trail so the top bar can show it.
 */
export function BreadcrumbProvider({ children }) {
    const [crumbs, setCrumbs] = useState([]);

    return <BreadcrumbContext.Provider value={{ crumbs, setCrumbs }}>{children}</BreadcrumbContext.Provider>;
}

/**
 * Puts a page's trail (`{ label, href? }` after the dashboard) in the top bar.
 */
export function useBreadcrumbs(crumbs) {
    const { setCrumbs } = useContext(BreadcrumbContext);
    const key = JSON.stringify(crumbs.map((crumb) => [crumb.label, crumb.href ?? null]));

    useLayoutEffect(() => {
        setCrumbs(crumbs);
        // The key captures every change that matters; the array itself is new on each render.
    }, [key, setCrumbs]);
}

/**
 * Sets the top bar's trail from inside the layout, for pages without a
 * page header.
 */
export function PageBreadcrumbs({ crumbs }) {
    useBreadcrumbs(crumbs);

    return null;
}

/**
 * The trail in the top bar: home, then the page's breadcrumbs. The dashboard
 * itself shows just its name. The pages in between show on wide screens only,
 * where the buttons beside the trail leave room for them.
 */
export default function HeaderBreadcrumbs({ className }) {
    const { t } = useTranslation();
    const { crumbs } = useContext(BreadcrumbContext);
    const PageIcon = currentPageIcon() ?? HomeIcon;

    const pageName = (label) => (
        <BreadcrumbPage className="flex min-w-0 items-center gap-2.5" dir="auto">
            <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-[0.625rem] bg-linear-to-br from-brand-mist to-[#dce8ff] text-brand-blue ring-1 ring-brand-blue/15 dark:from-white/10 dark:to-white/5 dark:text-brand-cyan dark:ring-white/10 rtl:bg-linear-to-bl"
            >
                <PageIcon className="size-4" strokeWidth={2.1} />
            </span>
            <span className="truncate font-display text-[1.0625rem] font-bold tracking-[-0.015em] text-heading">{label}</span>
        </BreadcrumbPage>
    );

    return (
        <Breadcrumb className={className}>
            <BreadcrumbList className="flex-nowrap gap-2 text-[0.9375rem] sm:gap-2">
                {crumbs.length === 0 ? (
                    <BreadcrumbItem className="min-w-0">{pageName(t('nav.dashboard'))}</BreadcrumbItem>
                ) : (
                    <BreadcrumbItem>
                        <BreadcrumbLink
                            render={<Link href={route('dashboard')} />}
                            aria-label={t('nav.dashboard')}
                            className="flex size-8 items-center justify-center rounded-[0.625rem] text-muted-foreground transition-colors hover:bg-brand-mist hover:text-brand-royal dark:hover:bg-white/10 dark:hover:text-foreground"
                        >
                            <HomeIcon className="size-[1.125rem]" />
                        </BreadcrumbLink>
                    </BreadcrumbItem>
                )}
                {crumbs.map((crumb, index) => {
                    const isLast = index === crumbs.length - 1;

                    return (
                        <Fragment key={crumb.label}>
                            <BreadcrumbSeparator className={cn('text-slate-300 rtl:rotate-180 dark:text-white/25', !isLast && 'hidden min-[1800px]:inline-flex')} />
                            <BreadcrumbItem className={isLast ? 'min-w-0' : 'hidden min-w-0 shrink-4 min-[1800px]:inline-flex'}>
                                {crumb.href && !isLast ? (
                                    <BreadcrumbLink
                                        render={<Link href={crumb.href} />}
                                        className="truncate rounded-md px-1 font-medium text-muted-foreground transition-colors hover:text-brand-royal dark:hover:text-foreground"
                                    >
                                        {crumb.label}
                                    </BreadcrumbLink>
                                ) : isLast ? (
                                    pageName(crumb.label)
                                ) : (
                                    <span className="truncate px-1 font-medium text-muted-foreground">{crumb.label}</span>
                                )}
                            </BreadcrumbItem>
                        </Fragment>
                    );
                })}
            </BreadcrumbList>
        </Breadcrumb>
    );
}
