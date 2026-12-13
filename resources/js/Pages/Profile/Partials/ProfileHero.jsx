import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { useAppearance } from '@/hooks/use-appearance';
import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { getInitials } from '@/lib/format';
import { usePage } from '@inertiajs/react';
import { BadgeCheckIcon, CalendarDaysIcon, LanguagesIcon, MailWarningIcon, MonitorIcon, MoonIcon, MonitorSmartphoneIcon, ShieldCheckIcon, SunIcon } from 'lucide-react';

const THEME_ICONS = { light: SunIcon, dark: MoonIcon, system: MonitorIcon };

/**
 * One fact about the account under the name, with its icon.
 */
function Fact({ icon: Icon, children }) {
    return (
        <li className="flex items-center gap-2 text-[0.8125rem] text-muted-foreground">
            <Icon aria-hidden="true" className="size-4 shrink-0 text-brand-ink" />
            <span className="min-w-0 truncate">{children}</span>
        </li>
    );
}

/**
 * The signed-in user at a glance, on a navy band: their initials, name and
 * email, their role and whether the email is confirmed, the company they
 * work in, and how long they have had the account, how many devices it is
 * open on and the theme and language this device shows.
 */
export default function ProfileHero({ memberSince, deviceCount }) {
    const { t, locale, formatDate } = useTranslation();
    const { user, role, company } = usePage().props.auth;
    const appearance = useAppearance();
    const ThemeIcon = THEME_ICONS[appearance];
    const isVerified = user.email_verified_at !== null;

    return (
        <Card className="gap-0 overflow-hidden pt-0">
            <div aria-hidden="true" className="relative h-24 overflow-hidden bg-linear-to-br from-brand-navy via-brand-navy to-brand-cyan sm:h-28 rtl:bg-linear-to-bl">
                <svg className="absolute inset-0 size-full text-white/[0.07]" xmlns="http://www.w3.org/2000/svg">
                    <defs>
                        <pattern id="settings-grid" width="28" height="28" patternUnits="userSpaceOnUse">
                            <path d="M28 0H0V28" fill="none" stroke="currentColor" strokeWidth="1" />
                        </pattern>
                    </defs>
                    <rect width="100%" height="100%" fill="url(#settings-grid)" />
                </svg>
            </div>

            <div className="flex flex-col gap-5 px-(--card-spacing) pb-(--card-spacing) md:flex-row md:items-end md:justify-between">
                <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-end">
                    <Avatar className="-mt-10 size-20 shrink-0 ring-4 ring-card sm:-mt-12 sm:size-24">
                        <AvatarFallback className="bg-linear-to-br from-brand-cyan to-brand-navy font-heading text-2xl font-bold text-white sm:text-3xl rtl:bg-linear-to-bl">
                            {getInitials(user.name)}
                        </AvatarFallback>
                    </Avatar>

                    <div className="flex min-w-0 flex-col gap-2">
                        <div className="flex min-w-0 flex-col gap-0.5">
                            <h2 dir="auto" className="truncate font-heading text-xl font-bold tracking-tight sm:text-2xl">
                                {user.name}
                            </h2>
                            <span className="truncate text-sm text-muted-foreground">{user.email}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="info">
                                <ShieldCheckIcon data-icon="inline-start" />
                                {role ?? t('settings.hero.teamMember')}
                            </Badge>
                            {isVerified ? (
                                <Badge variant="success">
                                    <BadgeCheckIcon data-icon="inline-start" />
                                    {t('settings.hero.verified')}
                                </Badge>
                            ) : (
                                <Badge variant="warning">
                                    <MailWarningIcon data-icon="inline-start" />
                                    {t('settings.hero.unverified')}
                                </Badge>
                            )}
                        </div>
                    </div>
                </div>

                <div className="flex flex-col gap-4 sm:flex-row sm:items-center md:justify-end">
                    {company && (
                        <div className="flex min-w-0 items-center gap-3 rounded-xl bg-muted/50 px-3 py-2.5 ring-1 ring-foreground/[0.06]">
                            <Avatar className="size-10 rounded-lg after:rounded-lg">
                                <AvatarImage src={company.logo_url ?? undefined} alt="" className="rounded-lg object-contain" />
                                <AvatarFallback className="rounded-lg bg-primary text-xs font-semibold text-primary-foreground">
                                    {getInitials(company.short_name ?? company.name)}
                                </AvatarFallback>
                            </Avatar>
                            <div className="grid min-w-0 leading-tight">
                                <span className="text-[0.6875rem] font-medium tracking-wide text-muted-foreground uppercase">{t('settings.workspace.company')}</span>
                                <span dir="auto" className="max-w-56 truncate font-heading text-sm font-semibold">
                                    {company.name}
                                </span>
                            </div>
                        </div>
                    )}

                    <ul className="grid gap-1.5 sm:min-w-52">
                        {memberSince && <Fact icon={CalendarDaysIcon}>{t('settings.hero.memberSince', { date: formatDate(memberSince) })}</Fact>}
                        {deviceCount > 0 && <Fact icon={MonitorSmartphoneIcon}>{t('settings.hero.devices', { count: deviceCount })}</Fact>}
                        <Fact icon={ThemeIcon}>
                            <span className="inline-flex items-center gap-1.5">
                                {t(`header.${appearance}`)}
                                <span aria-hidden="true">·</span>
                                <LanguagesIcon aria-hidden="true" className="size-3.5" />
                                {LOCALES[locale].name}
                            </span>
                        </Fact>
                    </ul>
                </div>
            </div>
        </Card>
    );
}
