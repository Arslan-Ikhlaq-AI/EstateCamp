import { SectionCard } from '@/Components/DetailCards';
import PasswordInput from '@/Components/PasswordInput';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { useForm } from '@inertiajs/react';
import { LogOutIcon, MonitorIcon, MonitorSmartphoneIcon, ShieldCheckIcon, SmartphoneIcon } from 'lucide-react';
import { useState } from 'react';

const UNITS = [
    ['year', 31_536_000],
    ['month', 2_592_000],
    ['week', 604_800],
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
];

/**
 * "5 minutes ago", "yesterday" and the like, in the chosen language.
 */
function useTimeAgo() {
    const { locale } = useTranslation();
    const relative = new Intl.RelativeTimeFormat(LOCALES[locale].intl, { numeric: 'auto' });

    return (iso) => {
        const seconds = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
        const [unit, size] = UNITS.find(([, length]) => Math.abs(seconds) >= length) ?? ['minute', 60];

        return relative.format(Math.round(seconds / size), unit);
    };
}

/**
 * One device the account is open on: what it is, where from and when it was
 * last used. This device is marked and listed first.
 */
function DeviceRow({ session }) {
    const { t } = useTranslation();
    const timeAgo = useTimeAgo();
    const Icon = session.isMobile ? SmartphoneIcon : MonitorIcon;
    const isRecent = Date.now() - new Date(session.lastActiveAt).getTime() < 5 * 60_000;

    return (
        <li className="flex items-center gap-4 px-(--card-spacing) py-4">
            <span
                aria-hidden="true"
                className={cn(
                    'relative flex size-11 shrink-0 items-center justify-center rounded-xl',
                    session.isCurrent ? 'bg-brand-cyan/12 text-brand-ink' : 'bg-muted text-muted-foreground',
                )}
            >
                <Icon className="size-5" />
                {(session.isCurrent || isRecent) && <span className="absolute -end-0.5 -top-0.5 size-3 rounded-full bg-success ring-2 ring-card" />}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-semibold">
                        {t('settings.devices.on', {
                            browser: session.browser ?? t('settings.devices.unknownBrowser'),
                            platform: session.platform ?? t('settings.devices.unknownPlatform'),
                        })}
                    </span>
                    {session.isCurrent && (
                        <Badge variant="success">
                            <ShieldCheckIcon data-icon="inline-start" />
                            {t('settings.devices.current')}
                        </Badge>
                    )}
                </span>
                <span className="truncate text-[0.8125rem] text-muted-foreground">
                    {[session.ipAddress, session.isCurrent || isRecent ? t('settings.devices.activeNow') : t('settings.devices.lastActive', { time: timeAgo(session.lastActiveAt) })]
                        .filter(Boolean)
                        .join(' · ')}
                </span>
            </div>
        </li>
    );
}

/**
 * Asks for the password, then signs the account out on every other device.
 */
function SignOutOthersDialog({ open, onOpenChange }) {
    const { t } = useTranslation();
    const form = useForm({ password: '' });

    const changeOpen = (isOpen) => {
        onOpenChange(isOpen);

        if (!isOpen) {
            form.clearErrors();
            form.reset();
        }
    };

    const submit = (event) => {
        event.preventDefault();

        form.delete(route('profile.sessions.destroy'), {
            preserveScroll: true,
            onSuccess: () => changeOpen(false),
            onError: () => document.getElementById('sessions-password')?.focus(),
            onFinish: () => form.reset(),
        });
    };

    return (
        <Dialog open={open} onOpenChange={changeOpen}>
            <DialogContent>
                <form onSubmit={submit} className="flex flex-col gap-6">
                    <DialogHeader>
                        <DialogTitle>{t('settings.devices.confirmTitle')}</DialogTitle>
                        <DialogDescription>{t('settings.devices.confirmDescription')}</DialogDescription>
                    </DialogHeader>

                    <Field data-invalid={form.errors.password ? true : undefined}>
                        <FieldLabel htmlFor="sessions-password">{t('settings.devices.password')}</FieldLabel>
                        <PasswordInput
                            id="sessions-password"
                            toggleLabel={t('settings.password.show')}
                            value={form.data.password}
                            onChange={(event) => form.setData('password', event.target.value)}
                            autoComplete="current-password"
                            autoFocus
                            aria-invalid={Boolean(form.errors.password)}
                            aria-describedby={form.errors.password ? 'sessions-password-error' : undefined}
                        />
                        <FieldError id="sessions-password-error">{form.errors.password}</FieldError>
                    </Field>

                    <DialogFooter>
                        <DialogClose render={<Button variant="outline" type="button" />}>{t('settings.devices.cancel')}</DialogClose>
                        <Button type="submit" disabled={form.processing || form.data.password === ''}>
                            {form.processing ? <Spinner data-icon="inline-start" /> : <LogOutIcon data-icon="inline-start" />}
                            {t('settings.devices.confirm')}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export default function DevicesCard({ sessions }) {
    const { t } = useTranslation();
    const [isConfirming, setIsConfirming] = useState(false);
    const others = sessions.filter((session) => !session.isCurrent).length;
    const ordered = [...sessions].sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent));

    return (
        <>
            <SectionCard
                icon={MonitorSmartphoneIcon}
                iconTone="navy"
                title={t('settings.devices.title')}
                description={t('settings.devices.description')}
                flush
                footer={
                    <>
                        <p className="text-[0.8125rem] text-muted-foreground">
                            {others > 0 ? t('settings.devices.others', { count: others }) : t('settings.devices.onlyThis')}
                        </p>
                        <Button type="button" variant="outline" disabled={others === 0} onClick={() => setIsConfirming(true)}>
                            <LogOutIcon data-icon="inline-start" />
                            {t('settings.devices.signOutOthers')}
                        </Button>
                    </>
                }
            >
                {ordered.length === 0 ? (
                    <p className="px-(--card-spacing) py-6 text-sm text-muted-foreground">{t('settings.devices.none')}</p>
                ) : (
                    <ul className="divide-y">
                        {ordered.map((session) => (
                            <DeviceRow key={session.id} session={session} />
                        ))}
                    </ul>
                )}
            </SectionCard>

            <SignOutOthersDialog open={isConfirming} onOpenChange={setIsConfirming} />
        </>
    );
}
