import AppHeader from '@/Components/AppHeader';
import AppSidebar from '@/Components/AppSidebar';
import { BreadcrumbProvider } from '@/Components/HeaderBreadcrumbs';
import { ExactAmountTooltip } from '@/Components/Money';
import TeamChat from '@/Components/TeamChat';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { useAppearanceClass } from '@/hooks/use-appearance';
import { useLocaleAttributes, useTranslation } from '@/hooks/use-translation';

// The sidebar component stores its open state in this cookie.
const isSidebarCollapsed = () =>
    document.cookie.split('; ').includes('sidebar_state=false');

/**
 * The website's sky over the top of every page: cyan, periwinkle and sun
 * light drifting slowly, fading into the canvas further down.
 */
function PageBackdrop() {
    return (
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[38rem] overflow-hidden print:hidden">
            <div className="absolute inset-0 bg-linear-to-b from-[#e8f3ff] via-[#f1f6fe] to-canvas dark:from-[#0c1640] dark:via-canvas" />
            <div className="absolute -top-64 -start-48 size-[40rem] rounded-full bg-[radial-gradient(closest-side,rgb(28_181_224/0.22),transparent)] motion-safe:animate-glow-drift dark:opacity-50" />
            <div className="absolute -top-72 -end-56 size-[44rem] rounded-full bg-[radial-gradient(closest-side,rgb(99_102_241/0.14),transparent)] motion-safe:animate-glow-drift-slow dark:opacity-50" />
            <div className="absolute top-40 start-1/3 h-72 w-[48rem] rounded-full bg-[radial-gradient(closest-side,rgb(248_225_160/0.35),transparent)] motion-safe:animate-glow-drift-slow dark:opacity-0" />
            <div className="absolute inset-x-0 bottom-0 h-48 bg-linear-to-b from-transparent to-canvas" />
        </div>
    );
}

export default function DashboardLayout({ children }) {
    useAppearanceClass();
    useLocaleAttributes();

    const { dir, isRtl } = useTranslation();

    return (
        <BreadcrumbProvider>
            <SidebarProvider defaultOpen={!isSidebarCollapsed()}>
                <a
                    href="#main-content"
                    className="sr-only rounded-md bg-popover px-3 py-2 text-sm font-medium shadow-(--overlay-shadow) focus:not-sr-only focus:fixed focus:top-2 focus:start-2 focus:z-50 focus:ring-3 focus:ring-ring/50"
                >
                    Skip to main content
                </a>

                <AppSidebar side={isRtl ? 'right' : 'left'} dir={dir} />

                <SidebarInset className="isolate min-w-0 bg-canvas">
                    <AppHeader />

                    <PageBackdrop />

                    <div
                        id="main-content"
                        tabIndex={-1}
                        className="mx-auto flex w-full max-w-[100rem] flex-1 flex-col gap-6 px-4 py-6 outline-none motion-safe:animate-enter md:px-8 md:py-8 lg:gap-8 xl:px-10 xl:py-10"
                    >
                        {children}
                    </div>
                </SidebarInset>

                <TeamChat />
                <ExactAmountTooltip />
            </SidebarProvider>
        </BreadcrumbProvider>
    );
}
