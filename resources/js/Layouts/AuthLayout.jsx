import AuthBackdrop from '@/Components/AuthBackdrop';
import AuthShowcase from '@/Components/AuthShowcase';
import BrandPanel, { CampPicture, PanelLogo } from '@/Components/BrandPanel';
import { Link } from '@inertiajs/react';

const appName = import.meta.env.VITE_APP_NAME || 'Laravel';

/**
 * The sign-in screens, in the dashboard's colours: on wide screens the royal
 * blue panel on the left and the form's white card on a misty canvas on the
 * right; on narrow ones a royal band over the card. `headerAction` sits at
 * the top of the form side, such as the way to sign up.
 */
export default function AuthLayout({ headerAction, children }) {
    return (
        <div className="auth-theme min-h-svh bg-canvas font-display text-foreground lg:grid lg:h-svh lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <AuthShowcase />

            <main className="relative isolate flex min-h-svh flex-col overflow-x-clip px-4 pb-6 sm:px-10 lg:min-h-0 lg:overflow-y-auto lg:px-12 lg:py-7">
                <AuthBackdrop />

                <BrandPanel as="div" className="-mx-4 h-52 shrink-0 px-5 pt-5 sm:-mx-10 sm:px-10 lg:hidden">
                    <CampPicture className="absolute -end-10 bottom-[-4.5rem] -z-10 h-60 w-auto sm:end-4" />
                    <PanelLogo tagline={false} />
                </BrandPanel>

                {headerAction && <div className="relative flex min-h-10 items-center justify-end text-sm text-slate-600 max-lg:order-1 max-lg:mt-6 max-lg:justify-center">{headerAction}</div>}

                <div className="relative flex flex-1 items-center justify-center max-lg:-mt-20 max-lg:flex-none lg:py-8">
                    <div className="w-full max-w-[28.5rem] rounded-3xl bg-white p-(--auth-card-spacing) shadow-(--elevated-shadow) ring-1 ring-slate-900/[0.06] [--auth-card-spacing:--spacing(6)] motion-safe:animate-enter sm:[--auth-card-spacing:--spacing(8)]">{children}</div>
                </div>

                <footer className="flex flex-wrap items-center justify-between gap-3 pt-5 text-xs text-slate-600 max-lg:order-2 max-lg:mt-auto">
                    <span>
                        &copy; {new Date().getFullYear()} {appName}. All rights reserved.
                    </span>
                    <Link href={route('terms')} className="rounded-sm font-semibold text-slate-700 underline-offset-4 outline-none hover:text-brand-royal hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
                        Terms of Service
                    </Link>
                </footer>
            </main>
        </div>
    );
}
