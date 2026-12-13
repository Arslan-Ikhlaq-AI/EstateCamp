import { SectionCard } from '@/Components/DetailCards';
import { setAppearance, useAppearance } from '@/hooks/use-appearance';
import { LOCALES, setLocale, useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { CheckIcon, MonitorIcon, MoonIcon, PaletteIcon, SunIcon } from 'lucide-react';

const THEMES = [
    { value: 'light', icon: SunIcon },
    { value: 'dark', icon: MoonIcon },
    { value: 'system', icon: MonitorIcon },
];

/**
 * A small drawing of the app in one theme: the navy sidebar, a header and
 * a few cards. "System" shows light and dark side by side.
 */
function ThemePreview({ theme }) {
    const pane = (isDark) => (
        <div className={cn('flex h-full flex-1 gap-1.5 p-1.5', isDark ? 'bg-[#0b1020]' : 'bg-white')}>
            <div className="flex w-5 shrink-0 flex-col gap-1 rounded-[0.3rem] bg-linear-to-b from-brand-navy to-[#0b2a6b] p-1">
                <span className="h-1 rounded-full bg-brand-cyan" />
                <span className="h-1 rounded-full bg-white/30" />
                <span className="h-1 rounded-full bg-white/30" />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className={cn('h-1.5 w-1/2 rounded-full', isDark ? 'bg-white/30' : 'bg-slate-300')} />
                <div className="grid flex-1 grid-cols-2 gap-1">
                    {[0, 1, 2, 3].map((cell) => (
                        <span key={cell} className={cn('rounded-[0.25rem] ring-1', isDark ? 'bg-white/[0.06] ring-white/10' : 'bg-slate-50 ring-slate-200')}>
                            {cell === 0 && <span className="m-1 block h-1 w-1/2 rounded-full bg-gold" />}
                        </span>
                    ))}
                </div>
            </div>
        </div>
    );

    return (
        <div aria-hidden="true" className="flex h-24 overflow-hidden rounded-lg ring-1 ring-foreground/10">
            {theme === 'system' ? (
                <>
                    {pane(false)}
                    {pane(true)}
                </>
            ) : (
                pane(theme === 'dark')
            )}
        </div>
    );
}

/**
 * A choice drawn as a card: a radio button underneath for keyboards and
 * screen readers, ringed in cyan with a tick once chosen.
 */
function ChoiceCard({ name, value, isChosen, onChoose, children }) {
    return (
        <label
            className={cn(
                'group/choice relative flex cursor-pointer flex-col gap-3 rounded-xl bg-card p-3 ring-1 ring-foreground/10 transition-[box-shadow,background-color] hover:bg-muted/40 has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
                isChosen && 'bg-brand-cyan/[0.04] ring-2 ring-brand-cyan hover:bg-brand-cyan/[0.06]',
            )}
        >
            <input type="radio" name={name} value={value} checked={isChosen} onChange={() => onChoose(value)} className="sr-only" />
            {children}
            <span
                aria-hidden="true"
                className={cn(
                    'absolute end-3 top-3 flex size-5 items-center justify-center rounded-full ring-1 transition-colors',
                    isChosen ? 'bg-brand-cyan text-white ring-brand-cyan' : 'bg-card ring-foreground/15',
                )}
            >
                {isChosen && <CheckIcon className="size-3" strokeWidth={3} />}
            </span>
        </label>
    );
}

/**
 * The theme and language this device shows, changed with a click and
 * applied at once. Both are kept on the device, like the header menus.
 */
export default function PreferencesCard() {
    const { t, locale } = useTranslation();
    const appearance = useAppearance();

    return (
        <SectionCard icon={PaletteIcon} iconTone="green" title={t('settings.preferences.title')} description={t('settings.preferences.description')} contentClassName="flex flex-col gap-7">
            <fieldset className="flex flex-col gap-3">
                <legend className="mb-3 flex flex-col gap-0.5">
                    <span className="text-sm font-semibold">{t('settings.preferences.theme')}</span>
                    <span className="text-[0.8125rem] text-muted-foreground">{t('settings.preferences.themeHint')}</span>
                </legend>
                <div className="grid gap-3 sm:grid-cols-3">
                    {THEMES.map(({ value, icon: Icon }) => (
                        <ChoiceCard key={value} name="appearance" value={value} isChosen={appearance === value} onChoose={setAppearance}>
                            <ThemePreview theme={value} />
                            <span className="flex items-center gap-2 text-sm font-medium">
                                <Icon className={cn('size-4', appearance === value ? 'text-brand-cyan' : 'text-muted-foreground')} />
                                {t(`header.${value}`)}
                            </span>
                        </ChoiceCard>
                    ))}
                </div>
            </fieldset>

            <fieldset className="flex flex-col gap-3">
                <legend className="mb-3 flex flex-col gap-0.5">
                    <span className="text-sm font-semibold">{t('settings.preferences.language')}</span>
                    <span className="text-[0.8125rem] text-muted-foreground">{t('settings.preferences.languageHint')}</span>
                </legend>
                <div className="grid gap-3 sm:grid-cols-2">
                    {Object.entries(LOCALES).map(([code, { name, dir }]) => (
                        <ChoiceCard key={code} name="language" value={code} isChosen={locale === code} onChoose={setLocale}>
                            <span className="flex items-center gap-3 pe-7">
                                <span
                                    aria-hidden="true"
                                    lang={code}
                                    className={cn(
                                        'flex size-11 shrink-0 items-center justify-center rounded-xl font-heading text-base font-bold',
                                        locale === code ? 'bg-linear-to-br from-brand-cyan to-brand-navy text-white rtl:bg-linear-to-bl' : 'bg-muted text-muted-foreground',
                                    )}
                                >
                                    {code === 'ar' ? 'ع' : 'Aa'}
                                </span>
                                <span className="flex min-w-0 flex-col gap-0.5">
                                    <span lang={code} dir={dir} className="text-sm font-semibold">
                                        {name}
                                    </span>
                                    <span className="text-[0.8125rem] text-muted-foreground">
                                        {t(`settings.preferences.${dir}`)}
                                        {locale === code && ` · ${t('settings.preferences.inUse')}`}
                                    </span>
                                </span>
                            </span>
                        </ChoiceCard>
                    ))}
                </div>
            </fieldset>
        </SectionCard>
    );
}
