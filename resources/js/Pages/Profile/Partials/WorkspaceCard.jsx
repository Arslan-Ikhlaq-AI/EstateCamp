import { SectionCard } from '@/Components/DetailCards';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useTranslation } from '@/hooks/use-translation';
import { getInitials } from '@/lib/format';
import { footerNavigation, navigation, useCanOpen } from '@/lib/navigation';
import { Link, usePage } from '@inertiajs/react';
import { Building2Icon, ChevronRightIcon } from 'lucide-react';

/**
 * The Configuration menu's pages, from the sidebar's own list.
 */
const CONFIGURATION = navigation.flatMap((group) => group.items).find((item) => item.title === 'nav.configuration')?.children ?? [];

const HELP = footerNavigation.find((link) => link.routeName === 'help');

/**
 * A way into another settings page, as a tile with its icon.
 */
function Shortcut({ link, hint }) {
    const { t } = useTranslation();
    const Icon = link.icon;

    return (
        <Link
            href={route(link.routeName)}
            className="group/shortcut flex items-center gap-3 rounded-xl p-3 ring-1 ring-foreground/[0.08] transition-[background-color,box-shadow] outline-none hover:bg-muted/50 hover:ring-brand-cyan/40 focus-visible:ring-3 focus-visible:ring-ring/50"
        >
            <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-cyan/10 text-brand-ink transition-colors group-hover/shortcut:bg-brand-cyan group-hover/shortcut:text-white">
                <Icon className="size-[1.125rem]" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{t(link.title)}</span>
                {hint && <span className="truncate text-xs text-muted-foreground">{hint}</span>}
            </span>
            <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-hover/shortcut:translate-x-0.5 rtl:rotate-180 rtl:group-hover/shortcut:-translate-x-0.5" />
        </Link>
    );
}

/**
 * The company the user works in and their role there, with shortcuts to
 * the company settings they may open, and help.
 */
export default function WorkspaceCard() {
    const { t } = useTranslation();
    const { company, role } = usePage().props.auth;
    const canOpen = useCanOpen();
    const shortcuts = CONFIGURATION.filter((link) => !link.adminOnly && canOpen(link));
    const platform = CONFIGURATION.filter((link) => link.adminOnly && canOpen(link));

    return (
        <SectionCard icon={Building2Icon} iconTone="navy" title={t('settings.workspace.title')} description={t('settings.workspace.description')} contentClassName="flex flex-col gap-6">
            {company ? (
                <dl className="grid gap-4 rounded-xl bg-muted/40 p-4 ring-1 ring-foreground/[0.06] sm:grid-cols-2">
                    <div className="flex min-w-0 items-center gap-3">
                        <Avatar className="size-11 rounded-lg after:rounded-lg">
                            <AvatarImage src={company.logo_url ?? undefined} alt="" className="rounded-lg object-contain" />
                            <AvatarFallback className="rounded-lg bg-primary text-sm font-semibold text-primary-foreground">{getInitials(company.short_name ?? company.name)}</AvatarFallback>
                        </Avatar>
                        <div className="flex min-w-0 flex-col gap-0.5">
                            <dt className="text-xs text-muted-foreground">{t('settings.workspace.company')}</dt>
                            <dd dir="auto" className="truncate font-heading text-sm font-semibold">
                                {company.name}
                            </dd>
                        </div>
                    </div>
                    <div className="flex min-w-0 flex-col justify-center gap-0.5 sm:border-s sm:ps-4">
                        <dt className="text-xs text-muted-foreground">{t('settings.workspace.role')}</dt>
                        <dd className="truncate text-sm font-semibold">{role ?? t('settings.hero.teamMember')}</dd>
                    </div>
                </dl>
            ) : (
                <p className="text-sm text-muted-foreground">{t('settings.workspace.noCompany')}</p>
            )}

            {[
                { key: 'company', title: t('settings.workspace.shortcuts'), links: shortcuts },
                { key: 'platform', title: t('nav.platform'), links: platform },
            ]
                .filter((group) => group.links.length > 0)
                .map((group) => (
                    <div key={group.key} className="flex flex-col gap-3">
                        <h3 className="text-sm font-semibold">{group.title}</h3>
                        <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                            {group.links.map((link) => (
                                <Shortcut key={link.routeName} link={link} />
                            ))}
                        </div>
                    </div>
                ))}

            {HELP && (
                <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                    <Shortcut link={HELP} hint={t('settings.workspace.helpHint')} />
                </div>
            )}
        </SectionCard>
    );
}
