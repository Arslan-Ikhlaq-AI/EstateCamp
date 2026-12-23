import CommandMenu from '@/Components/CommandMenu';
import HeaderBreadcrumbs from '@/Components/HeaderBreadcrumbs';
import LanguageMenu from '@/Components/LanguageMenu';
import NotificationsMenu from '@/Components/NotificationsMenu';
import PageVideoButton from '@/Components/PageVideoButton';
import QuickCreateMenu from '@/Components/QuickCreateMenu';
import ScoutMark from '@/Components/ScoutMark';
import ThemeMenu from '@/Components/ThemeMenu';
import UserMenu from '@/Components/UserMenu';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger, useSidebar } from '@/components/ui/sidebar';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { SCOUT_TAB } from '@/lib/scout';
import { PanelLeftCloseIcon, PanelLeftOpenIcon } from 'lucide-react';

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
 * The way to ECScout, the AI assistant, from any page: its star in the icon
 * pill, for those who may use it. ECScout opens in its own tab, the same one
 * the dashboard's box uses.
 */
function ScoutButton() {
    const { t } = useTranslation();
    const can = useCan();

    if (!can('assistant.view')) {
        return null;
    }

    const label = `${t('assistant.ask')} ${t('assistant.opensNewTab')}`;

    return (
        <Button variant="ghost" size="icon" nativeButton={false} aria-label={label} title={t('assistant.ask')} render={<a href={route('assistant')} target={SCOUT_TAB} />}>
            <ScoutMark className="size-6 rounded-full" />
        </Button>
    );
}

/**
 * The bar above every app page: the sidebar toggle and where you are on the
 * left; search, the Create menu, ECScout, the page's video, language, theme,
 * notifications and the account on the right.
 */
export default function AppHeader() {
    const { t } = useTranslation();

    return (
        <header
            data-slot="app-header"
            className="sticky top-0 z-20 flex h-[4.25rem] shrink-0 items-center gap-3 border-b border-slate-200/80 bg-surface px-4 max-sm:gap-2 max-sm:px-3 shadow-[0_1px_2px_rgb(15_23_42/0.03)] md:px-6 xl:px-10 dark:border-border"
        >
            <SidebarToggle />
            <Separator orientation="vertical" className="hidden data-vertical:h-7 data-vertical:self-auto md:block" />

            <HeaderBreadcrumbs className="hidden min-w-0 flex-1 md:block" />

            <div className="ms-auto flex shrink-0 items-center gap-1 sm:gap-2">
                <CommandMenu />
                <QuickCreateMenu />
                <div className="flex items-center gap-0.5 rounded-full bg-muted/70 p-0.5 ring-1 ring-border/60 sm:ms-1 [&_[data-slot=button]]:rounded-full [&_[data-slot=button]]:hover:bg-surface [&_[data-slot=button]]:hover:shadow-xs [&_[data-slot=button][aria-expanded=true]]:bg-surface">
                    <ScoutButton />
                    <PageVideoButton />
                    <LanguageMenu />
                    {/* On phones the theme is chosen on the settings page, which leaves room for the rest. */}
                    <span className="max-sm:hidden">
                        <ThemeMenu />
                    </span>
                    <NotificationsMenu />
                </div>
                <UserMenu />
            </div>
        </header>
    );
}
