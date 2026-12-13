import { useBreadcrumbs } from '@/Components/HeaderBreadcrumbs';
import { Link } from '@inertiajs/react';
import { MapPinIcon } from 'lucide-react';
import { Fragment } from 'react';

/**
 * A small dot between the facts about the property.
 */
function Separator() {
    return <span aria-hidden="true" className="size-1 shrink-0 rounded-full bg-muted-foreground/35" />;
}

/**
 * The top of a property's payments page. The title sits plain on the page,
 * like the dashboard's greeting: the page's name, the property it belongs
 * to (code, `details` such as its type, and `place`) and the buttons that
 * add money in or out. Under it, the `children` (the switch between
 * payments in and out, and the period) sit on a white bar that sticks
 * under the top bar, so they are always in reach. The trail from the
 * dashboard shows in the top bar, as `breadcrumbs`.
 */
export default function PaymentsHeader({ breadcrumbs, title, property, details = [], place, actions, children }) {
    useBreadcrumbs(breadcrumbs);

    return (
        <>
            <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex min-w-0 flex-col gap-1.5">
                    <h1 className="font-display text-[1.75rem] leading-tight font-extrabold tracking-[-0.03em] text-heading sm:text-[2rem]">{title}</h1>
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.9375rem] text-muted-foreground">
                        <Link
                            href={route('properties.show', property.id)}
                            dir="auto"
                            className="font-semibold text-heading underline-offset-4 hover:text-brand-royal hover:underline"
                        >
                            {property.name}
                        </Link>
                        {property.code && (
                            <span className="rounded-md bg-blue-50 px-1.5 font-mono text-xs leading-5 text-brand-royal ring-1 ring-brand-blue/15 ring-inset dark:bg-white/5 dark:text-brand-cyan">
                                {property.code}
                            </span>
                        )}
                        {details.filter(Boolean).map((detail) => (
                            <Fragment key={detail}>
                                <Separator />
                                <span dir="auto">{detail}</span>
                            </Fragment>
                        ))}
                        {place && (
                            <>
                                <Separator />
                                <span dir="auto" className="inline-flex items-center gap-1">
                                    <MapPinIcon aria-hidden="true" className="size-3.5 shrink-0" />
                                    {place}
                                </span>
                            </>
                        )}
                    </p>
                </div>
                {actions && <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">{actions}</div>}
            </header>

            {/* Stuck a little below the top bar while scrolling, floating over the sections. */}
            <div className="sticky top-[5rem] z-10 flex flex-col gap-3 rounded-2xl bg-card p-2 shadow-[0_10px_30px_-14px_rgb(15_23_42/0.25)] ring-1 ring-foreground/[0.07] sm:flex-row sm:items-center sm:justify-between">
                {children}
            </div>
        </>
    );
}
