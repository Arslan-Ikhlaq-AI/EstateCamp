import CommandMenu from '@/Components/CommandMenu';
import HeaderBreadcrumbs from '@/Components/HeaderBreadcrumbs';
import LanguageMenu from '@/Components/LanguageMenu';
import NotificationsMenu from '@/Components/NotificationsMenu';
import QuickCreateMenu from '@/Components/QuickCreateMenu';
import ScoutLink from '@/Components/ScoutLink';
import ScoutMark from '@/Components/ScoutMark';
import ThemeMenu from '@/Components/ThemeMenu';
import UserMenu from '@/Components/UserMenu';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger, useSidebar } from '@/components/ui/sidebar';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { ArrowUpRightIcon, PanelLeftCloseIcon, PanelLeftOpenIcon } from 'lucide-react';

/**
 * The way to Scout, the AI assistant, for those who may use it: its mark
 * and name on a pill (the mark alone on phones). Scout opens in a tab of
 * its own, which the small arrow hints at.
 */
function AskScoutButton() {
    const { t } = useTranslation();
    const can = useCan();

    if (!can('assistant.view')) {
        return null;
    }

    return (
        <Button
            variant="outline"
            nativeButton={false}
            render={<ScoutLink />}
            className="h-9 gap-2 rounded-full border-brand-cyan/35 bg-linear-to-r from-brand-cyan/12 to-brand-blue/5 ps-1 pe-1 font-semibold text-brand-navy shadow-none hover:border-brand-cyan/60 hover:bg-transparent hover:ring-4 hover:ring-brand-cyan/15 sm:pe-3 dark:text-foreground"
        >
            <ScoutMark className="size-7 rounded-full" />
            <span className="max-sm:sr-only">{t('assistant.ask')}</span>
            <ArrowUpRightIcon aria-hidden="true" className="hidden size-3.5 text-muted-foreground sm:block rtl:-scale-x-100" />
        </Button>
    );
}

/**
 * Opens and closes the sidebar: a white tile in the website's blues, its icon
 * showing which way the sidebar will go.
 */
function SidebarToggle() {
    const { t } = useTranslation();
    const { state, isMobile } = useSidebar();
    const Icon = state === 'expanded' && !isMobile ? PanelLeftCloseIcon : PanelLeftOpenIcon;

    return (
        <SidebarTrigger
            aria-label={t('header.toggleSidebar')}
            className="-ms-1 size-10 rounded-xl bg-white text-brand-royal shadow-xs ring-1 ring-slate-200 transition-[background-color,box-shadow,color] hover:bg-brand-mist hover:text-brand-blue hover:shadow-sm hover:ring-brand-blue/25 dark:bg-white/5 dark:text-foreground dark:ring-white/10 dark:hover:bg-white/10 rtl:rotate-180"
        >
            <Icon className="size-5 transition-transform duration-200 group-hover/button:scale-110" strokeWidth={1.75} />
        </SidebarTrigger>
    );
}

/**
 * The bar above every app page: the sidebar toggle and where you are on the
 * left; Scout, search, the Create menu, language, theme, notifications and
 * the account on the right.
 */
export default function AppHeader() {
    const { t } = useTranslation();

    return (
        <header
            data-slot="app-header"
            className="sticky top-0 z-20 flex h-[4.25rem] shrink-0 items-center gap-3 border-b border-slate-200/80 bg-surface px-4 shadow-[0_1px_2px_rgb(15_23_42/0.03)] md:px-6 xl:px-10 dark:border-border"
        >
            <SidebarToggle />
            <Separator orientation="vertical" className="hidden data-vertical:h-7 data-vertical:self-auto md:block" />

            <HeaderBreadcrumbs className="hidden min-w-0 flex-1 md:block" />

            <div className="ms-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
                <AskScoutButton />
                <CommandMenu />
                <QuickCreateMenu />
                <div className="flex items-center gap-0.5 rounded-full bg-muted/70 p-0.5 ring-1 ring-border/60 sm:ms-1 [&_[data-slot=button]]:rounded-full [&_[data-slot=button]]:hover:bg-surface [&_[data-slot=button]]:hover:shadow-xs [&_[data-slot=button][aria-expanded=true]]:bg-surface">
                    <LanguageMenu />
                    <ThemeMenu />
                    <NotificationsMenu />
                </div>
                <UserMenu />
            </div>
        </header>
    );
}
