import AuthBackdrop from '@/Components/AuthBackdrop';
import AuthShowcase from '@/Components/AuthShowcase';
import { BrandMark, BrandWordmark } from '@/Components/BrandLogo';
import { Link } from '@inertiajs/react';

const appName = import.meta.env.VITE_APP_NAME || 'Laravel';

/**
 * The sign-in screens: on wide screens the camp picture on the left and the
 * form on the right, on a calm white surface. `headerAction` sits at the top
 * of the form side, such as the way to sign up.
 */
export default function AuthLayout({ headerAction, children }) {
    return (
        <div className="auth-theme grid min-h-svh bg-white font-display text-foreground lg:h-svh lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <AuthShowcase />

            <main className="relative isolate flex flex-col overflow-y-auto px-6 py-6 sm:px-10 lg:px-14 lg:py-8">
                <AuthBackdrop />

                <header className="flex min-h-10 items-center justify-between gap-4">
                    <span className="group/brand flex items-center gap-2.5 lg:invisible">
                        <BrandMark className="size-10" />
                        <BrandWordmark className="text-[1.5rem] text-brand-navy" />
                    </span>
                    {headerAction && <div className="text-sm text-muted-foreground">{headerAction}</div>}
                </header>

                <div className="flex flex-1 items-center justify-center py-10">
                    <div className="w-full max-w-[25rem] 2xl:max-w-md">{children}</div>
                </div>

                <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 pt-5 text-xs text-muted-foreground">
                    <span>
                        &copy; {new Date().getFullYear()} {appName}. All rights reserved.
                    </span>
                    <Link href={route('terms')} className="rounded-sm font-medium text-slate-600 underline-offset-4 outline-none hover:text-brand-royal hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
                        Terms of Service
                    </Link>
                </footer>
            </main>
        </div>
    );
}
