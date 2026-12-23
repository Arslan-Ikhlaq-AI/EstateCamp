import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupLabel,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarMenuSub,
    SidebarMenuSubButton,
    SidebarMenuSubItem,
    SidebarRail,
    useSidebar,
} from '@/components/ui/sidebar';
import { useTranslation } from '@/hooks/use-translation';
import { getInitials } from '@/lib/format';
import { footerNavigation, isCurrentRoute, isLinkActive, navigation, useCanOpen } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { Link, router, usePage } from '@inertiajs/react';
import { Building2Icon, CheckIcon, ChevronRightIcon, ChevronsUpDownIcon, ChevronUpIcon, CrownIcon, GiftIcon, LayoutGridIcon, SettingsIcon, Undo2Icon } from 'lucide-react';
import { Fragment } from 'react';

function NavLink({ item }) {
    const { t } = useTranslation();
    const isActive = isCurrentRoute(item.routeName, item.activeFor);

    return (
        <SidebarMenuItem>
            <SidebarMenuButton
                isActive={isActive}
                tooltip={{ children: t(item.title), side: 'inline-end' }}
                aria-current={isActive ? 'page' : undefined}
                render={<Link href={route(item.routeName)} />}
            >
                <item.icon />
                <span>{t(item.title)}</span>
            </SidebarMenuButton>
        </SidebarMenuItem>
    );
}

/**
 * In icon-only mode a nested section opens as a flyout menu, so its pages
 * stay one click away without expanding the sidebar.
 */
/**
 * Whether the link at `index` is the first under its heading.
 */
const startsHeading = (children, index) => Boolean(children[index].heading) && children[index].heading !== children[index - 1]?.heading;

function NavFlyout({ item, children: links, isActive }) {
    const { t } = useTranslation();
    const children = links.flatMap((link) => (link.children ? link.children.map((child) => ({ ...child, heading: link.title })) : [link]));

    return (
        <SidebarMenuItem>
            <DropdownMenu>
                <DropdownMenuTrigger render={<SidebarMenuButton isActive={isActive} aria-label={t(item.title)} />}>
                    <item.icon />
                    <span>{t(item.title)}</span>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="inline-end" align="start" sideOffset={12} className="w-60">
                    <DropdownMenuGroup>
                        <DropdownMenuLabel>{t(item.title)}</DropdownMenuLabel>
                        {children.map((child, index) => {
                            const isChildActive = isCurrentRoute(child.routeName, child.activeFor);

                            return (
                                <Fragment key={child.routeName}>
                                    {startsHeading(children, index) && (
                                        <>
                                            <DropdownMenuSeparator />
                                            <DropdownMenuLabel>{t(child.heading)}</DropdownMenuLabel>
                                        </>
                                    )}
                                    <DropdownMenuItem aria-current={isChildActive ? 'page' : undefined} render={<Link href={route(child.routeName)} />}>
                                        {child.icon && <child.icon className="text-muted-foreground" />}
                                        {t(child.title)}
                                        {isChildActive && <CheckIcon className="ms-auto text-brand-ink" />}
                                    </DropdownMenuItem>
                                </Fragment>
                            );
                        })}
                    </DropdownMenuGroup>
                </DropdownMenuContent>
            </DropdownMenu>
        </SidebarMenuItem>
    );
}

/**
 * A sub-menu inside a section, such as Rent under Payments: it opens on
 * click to show its own pages, indented under it.
 */
function NavSubMenu({ item }) {
    const { t } = useTranslation();
    const isActive = item.children.some(isLinkActive);

    return (
        <Collapsible defaultOpen={isActive} render={<SidebarMenuSubItem />}>
            <CollapsibleTrigger
                render={<SidebarMenuSubButton render={<button type="button" />} className={cn('group/sub w-full cursor-pointer', isActive && 'font-semibold text-sidebar-accent-foreground')} />}
            >
                <item.icon className={cn(isActive && 'text-sidebar-primary')} />
                <span>{t(item.title)}</span>
                <ChevronRightIcon className="ms-auto size-3.5! opacity-50 transition-transform duration-200 group-data-[panel-open]/sub:rotate-90 rtl:-scale-x-100 rtl:group-data-[panel-open]/sub:-rotate-90" />
            </CollapsibleTrigger>
            <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0 [&[hidden]:not([hidden='until-found'])]:hidden">
                <SidebarMenuSub className="mx-2 mt-0.5 mb-1 border-sidebar-border/70">
                    {item.children.map((child) => {
                        const isChildActive = isCurrentRoute(child.routeName, child.activeFor);

                        return (
                            <SidebarMenuSubItem key={child.routeName}>
                                <SidebarMenuSubButton
                                    size="sm"
                                    isActive={isChildActive}
                                    aria-current={isChildActive ? 'page' : undefined}
                                    render={<Link href={route(child.routeName)} />}
                                >
                                    <span>{t(child.title)}</span>
                                </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                        );
                    })}
                </SidebarMenuSub>
            </CollapsibleContent>
        </Collapsible>
    );
}

function NavSection({ item }) {
    const { t } = useTranslation();
    const { state, isMobile } = useSidebar();
    const canOpenLink = useCanOpen();

    const children = item.children
        .filter(canOpenLink)
        .map((child) => (child.children ? { ...child, children: child.children.filter(canOpenLink) } : child));
    const isActive = children.some(isLinkActive);

    if (state === 'collapsed' && !isMobile) {
        return <NavFlyout item={item} isActive={isActive}>{children}</NavFlyout>;
    }

    return (
        <Collapsible defaultOpen={isActive} render={<SidebarMenuItem />}>
            <CollapsibleTrigger
                render={
                    <SidebarMenuButton
                        className={cn('group/trigger', isActive && 'font-semibold text-sidebar-accent-foreground [&>svg:first-child]:text-sidebar-primary')}
                    />
                }
            >
                <item.icon />
                <span>{t(item.title)}</span>
                <ChevronRightIcon className="ms-auto size-4! opacity-50 transition-transform duration-200 group-data-[panel-open]/trigger:rotate-90 rtl:-scale-x-100 rtl:group-data-[panel-open]/trigger:-rotate-90" />
            </CollapsibleTrigger>
            <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0 [&[hidden]:not([hidden='until-found'])]:hidden">
                <SidebarMenuSub className="mt-1 mb-1.5">
                    {children.map((child, index) => {
                        if (child.children) {
                            return <NavSubMenu key={child.title} item={child} />;
                        }

                        const isChildActive = isCurrentRoute(child.routeName, child.activeFor);

                        return (
                            <Fragment key={child.routeName}>
                                {startsHeading(children, index) && (
                                    <li aria-hidden="true" className="px-3 pt-3 pb-1 text-[0.8125rem] font-semibold tracking-[0.1em] text-sidebar-foreground/45 uppercase">
                                        {t(child.heading)}
                                    </li>
                                )}
                                <SidebarMenuSubItem>
                                    <SidebarMenuSubButton
                                        isActive={isChildActive}
                                        aria-current={isChildActive ? 'page' : undefined}
                                        render={<Link href={route(child.routeName)} />}
                                    >
                                        <span>{t(child.title)}</span>
                                    </SidebarMenuSubButton>
                                </SidebarMenuSubItem>
                            </Fragment>
                        );
                    })}
                </SidebarMenuSub>
            </CollapsibleContent>
        </Collapsible>
    );
}

/**
 * The top of the sidebar belongs to the signed-in company: its logo (or
 * initials), its name, the user's role there and the company's plan, with
 * its free month while that runs. Users without a company
 * see a neutral placeholder instead. For the parent super admin it opens
 * the company switcher: every company to work in, and the way back.
 */
function CompanyBrand() {
    const { t } = useTranslation();
    const { company, role, switcher } = usePage().props.auth;
    const name = company?.name ?? t('common.tagline');

    const content = (
        <>
            <CompanyAvatar company={company} className="size-11 shadow-lg ring-2 shadow-black/20 ring-white/25 group-data-[collapsible=icon]:size-10 group-data-[collapsible=icon]:ring-0" />
            <span className="grid min-w-0 flex-1 leading-tight whitespace-normal!">
                <span className="line-clamp-2 text-[0.9375rem] font-bold text-white" dir="auto">
                    {name}
                </span>
                {switcher?.isElsewhere ? (
                    <span className="mt-0.5 truncate text-xs text-brand-sun">{t('permissions.switcher.elsewhere')}</span>
                ) : (
                    company && role && <span className="mt-0.5 truncate text-xs text-sidebar-foreground">{role}</span>
                )}
                {company?.plan && (
                    <span className="mt-1.5 flex flex-wrap items-center gap-1">
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-sun px-2 py-0.5 text-[0.6875rem] leading-4 font-bold text-brand-navy">
                            <CrownIcon aria-hidden="true" className="size-3" />
                            {t('permissions.allowance.plan', { name: company.plan.name })}
                        </span>
                        {company.plan.freeUntil && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[0.6875rem] leading-4 font-semibold text-white">
                                <GiftIcon aria-hidden="true" className="size-3" />
                                {t('permissions.allowance.freeMonth')}
                            </span>
                        )}
                    </span>
                )}
            </span>
        </>
    );
    const buttonClassName =
        'h-auto gap-3 rounded-2xl bg-white/[0.09] p-2.5 shadow-lg shadow-black/10 inset-ring inset-ring-white/15 hover:bg-white/[0.15] group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:shadow-none group-data-[collapsible=icon]:inset-ring-0';

    if (!switcher) {
        return (
            <SidebarMenu>
                <SidebarMenuItem>
                    <SidebarMenuButton size="lg" className={buttonClassName} tooltip={{ children: name, side: 'inline-end' }} render={<Link href={route('dashboard')} />}>
                        {content}
                    </SidebarMenuButton>
                </SidebarMenuItem>
            </SidebarMenu>
        );
    }

    return (
        <SidebarMenu>
            <SidebarMenuItem>
                <DropdownMenu>
                    <DropdownMenuTrigger
                        render={
                            <SidebarMenuButton
                                size="lg"
                                className={cn(buttonClassName, switcher.isElsewhere && 'inset-ring-brand-sun/40')}
                                aria-label={t('permissions.switcher.label')}
                            />
                        }
                    >
                        {content}
                        <ChevronsUpDownIcon className="size-4 shrink-0 text-sidebar-foreground group-data-[collapsible=icon]:hidden" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent side="bottom" align="start" className="max-h-[70vh] w-72 overflow-y-auto">
                        <DropdownMenuGroup>
                            <DropdownMenuLabel>{t('permissions.switcher.title')}</DropdownMenuLabel>
                            {switcher.companies.map((option) => {
                                const isCurrent = option.id === company?.id;

                                return (
                                    <DropdownMenuItem
                                        key={option.id}
                                        aria-current={isCurrent ? 'true' : undefined}
                                        onClick={() => !isCurrent && router.post(route('admin.companies.open', option.id))}
                                    >
                                        <CompanyAvatar company={option} className="size-6 rounded-md after:rounded-md" />
                                        <span dir="auto" className="min-w-0 flex-1 truncate">
                                            {option.name}
                                        </span>
                                        {isCurrent && <CheckIcon className="text-brand-ink" />}
                                    </DropdownMenuItem>
                                );
                            })}
                        </DropdownMenuGroup>
                        <DropdownMenuSeparator />
                        <DropdownMenuGroup>
                            {switcher.isElsewhere && (
                                <DropdownMenuItem onClick={() => router.delete(route('admin.companies.leave'))}>
                                    <Undo2Icon />
                                    {t('permissions.switcher.back')}
                                </DropdownMenuItem>
                            )}
                            <DropdownMenuItem render={<Link href={route('admin.companies.index')} />}>
                                <LayoutGridIcon />
                                {t('permissions.switcher.all')}
                            </DropdownMenuItem>
                        </DropdownMenuGroup>
                    </DropdownMenuContent>
                </DropdownMenu>
            </SidebarMenuItem>
        </SidebarMenu>
    );
}

/**
 * A company's logo, or its initials (a building when there is no company).
 */
function CompanyAvatar({ company, className }) {
    return (
        <Avatar className={cn('rounded-xl after:rounded-xl', className)}>
            {company && <AvatarImage src={company.logo_url ?? undefined} alt="" className="rounded-[inherit] bg-white" />}
            <AvatarFallback className="rounded-[inherit] bg-linear-to-br from-brand-cyan to-[#0b4f8a] text-xs font-bold text-white">
                {company ? getInitials(company.short_name ?? company.name) : <Building2Icon className="size-5" />}
            </AvatarFallback>
        </Avatar>
    );
}

export default function AppSidebar(props) {
    return (
        <Sidebar collapsible="icon" variant="sidebar" {...props}>
            <SidebarHeader className="pt-5 pb-3">
                <CompanyBrand />
            </SidebarHeader>

            <SidebarContent className="gap-1">
                {navigation.map((group) => (
                    <NavGroup key={group.label} group={group} />
                ))}
            </SidebarContent>

            <SidebarFooter className="border-t border-sidebar-border pt-2 pb-3">
                <FooterMenu />
            </SidebarFooter>

            <SidebarRail />
        </Sidebar>
    );
}

/**
 * Settings and help behind one button at the foot of the sidebar, opening
 * upwards (sideways when the sidebar is icons only), to leave the room to
 * the menu above.
 */
function FooterMenu() {
    const { t } = useTranslation();
    const { state, isMobile } = useSidebar();
    const isIconOnly = state === 'collapsed' && !isMobile;
    const isActive = footerNavigation.some((item) => isCurrentRoute(item.routeName, item.activeFor));

    return (
        <SidebarMenu>
            <SidebarMenuItem>
                <DropdownMenu>
                    <DropdownMenuTrigger render={<SidebarMenuButton isActive={isActive} aria-label={t('nav.settingsAndHelp')} />}>
                        <SettingsIcon />
                        <span>{t('nav.settingsAndHelp')}</span>
                        <ChevronUpIcon className="ms-auto size-4! opacity-50" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent side={isIconOnly ? 'inline-end' : 'top'} align={isIconOnly ? 'end' : 'start'} sideOffset={isIconOnly ? 12 : 6} className="min-w-52">
                        <DropdownMenuGroup>
                            {footerNavigation.map((item) => {
                                const isItemActive = isCurrentRoute(item.routeName, item.activeFor);

                                return (
                                    <DropdownMenuItem key={item.routeName} aria-current={isItemActive ? 'page' : undefined} render={<Link href={route(item.routeName)} />}>
                                        <item.icon className="text-muted-foreground" />
                                        {t(item.title)}
                                        {isItemActive && <CheckIcon className="ms-auto text-brand-ink" />}
                                    </DropdownMenuItem>
                                );
                            })}
                        </DropdownMenuGroup>
                    </DropdownMenuContent>
                </DropdownMenu>
            </SidebarMenuItem>
        </SidebarMenu>
    );
}

/**
 * One labelled group of the sidebar, with only the links the user may open;
 * a group or section left empty is not shown.
 */
function NavGroup({ group }) {
    const { t } = useTranslation();
    const canOpenLink = useCanOpen();
    const items = group.items.filter((item) => (item.children ? item.children.some(canOpenLink) : canOpenLink(item)));

    if (items.length === 0) {
        return null;
    }

    return (
        <SidebarGroup>
            <SidebarGroupLabel className="mb-0.5 text-white/50">
                {t(group.label)}
            </SidebarGroupLabel>
            <SidebarMenu className="gap-px">
                {items.map((item) =>
                    item.children ? <NavSection key={item.title} item={item} /> : <NavLink key={item.title} item={item} />,
                )}
            </SidebarMenu>
        </SidebarGroup>
    );
}
