import { SectionCard } from '@/Components/DetailCards';
import PasswordInput from '@/Components/PasswordInput';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { useForm } from '@inertiajs/react';
import { CheckIcon, CircleIcon, KeyRoundIcon, LockKeyholeIcon, XIcon } from 'lucide-react';
import { SaveState } from './UpdateProfileInformationForm';

/**
 * What makes a password hard to guess, each checked as it is typed.
 */
const TIPS = [
    { key: 'length', test: (value) => value.length >= 8 },
    { key: 'mixed', test: (value) => /[a-z]/.test(value) && /[A-Z]/.test(value) },
    { key: 'number', test: (value) => /\d/.test(value) },
    { key: 'symbol', test: (value) => /[^A-Za-z0-9]/.test(value) },
];

const LEVELS = [
    { key: 'weak', bar: 'bg-destructive', text: 'text-destructive' },
    { key: 'fair', bar: 'bg-warning', text: 'text-warning' },
    { key: 'good', bar: 'bg-brand-cyan', text: 'text-brand-ink' },
    { key: 'strong', bar: 'bg-success', text: 'text-success' },
];

/**
 * How strong the new password is, on four steps, with the tips it meets.
 * A long password counts for more. It only advises: the server decides.
 */
function PasswordStrength({ value }) {
    const { t } = useTranslation();
    const met = TIPS.filter((tip) => tip.test(value)).length;
    const score = value === '' ? 0 : Math.max(1, Math.min(4, met + (value.length >= 12 ? 1 : 0) - (value.length < 8 ? 1 : 0)));
    const level = score > 0 ? LEVELS[score - 1] : null;

    return (
        <div className="flex flex-col gap-3 rounded-xl bg-muted/40 p-4 ring-1 ring-foreground/[0.06]">
            <div className="flex items-center justify-between gap-3 text-[0.8125rem]">
                <span className="font-medium">{t('settings.password.strength.label')}</span>
                <span aria-live="polite" className={cn('font-semibold', level?.text ?? 'text-muted-foreground')}>
                    {level ? t(`settings.password.strength.${level.key}`) : t('settings.password.strength.empty')}
                </span>
            </div>
            <div aria-hidden="true" className="grid grid-cols-4 gap-1.5">
                {LEVELS.map((step, index) => (
                    <span key={step.key} className={cn('h-1.5 rounded-full bg-foreground/[0.08] transition-colors duration-300', index < score && level.bar)} />
                ))}
            </div>
            <ul className="grid gap-1.5 sm:grid-cols-2">
                {TIPS.map((tip) => {
                    const isMet = tip.test(value);

                    return (
                        <li key={tip.key} className={cn('flex items-center gap-2 text-[0.8125rem] transition-colors', isMet ? 'text-foreground' : 'text-muted-foreground')}>
                            <span
                                className={cn(
                                    'flex size-4 shrink-0 items-center justify-center rounded-full transition-colors',
                                    isMet ? 'bg-success text-white' : 'text-muted-foreground/60',
                                )}
                            >
                                {isMet ? <CheckIcon className="size-3" strokeWidth={3} /> : <CircleIcon className="size-3.5" />}
                            </span>
                            {t(`settings.password.tips.${tip.key}`)}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

export default function UpdatePasswordForm() {
    const { t } = useTranslation();

    const { data, setData, errors, put, reset, processing, recentlySuccessful } = useForm({
        current_password: '',
        password: '',
        password_confirmation: '',
    });

    const updatePassword = (event) => {
        event.preventDefault();

        put(route('password.update'), {
            preserveScroll: true,
            onSuccess: () => reset(),
            onError: (errors) => {
                if (errors.password) {
                    reset('password', 'password_confirmation');
                    document.getElementById('password')?.focus();
                }

                if (errors.current_password) {
                    reset('current_password');
                    document.getElementById('current_password')?.focus();
                }
            },
        });
    };

    const passwordField = (name, autoComplete) => (
        <Field data-invalid={errors[name] ? true : undefined}>
            <FieldLabel htmlFor={name}>{t({ current_password: 'settings.password.current', password: 'settings.password.new', password_confirmation: 'settings.password.confirm' }[name])}</FieldLabel>
            <PasswordInput
                id={name}
                icon={name === 'current_password' ? LockKeyholeIcon : KeyRoundIcon}
                toggleLabel={t('settings.password.show')}
                value={data[name]}
                onChange={(event) => setData(name, event.target.value)}
                autoComplete={autoComplete}
                aria-invalid={Boolean(errors[name])}
                aria-describedby={errors[name] ? `${name}-error` : undefined}
            />
            <FieldError id={`${name}-error`}>{errors[name]}</FieldError>
        </Field>
    );

    const isConfirmTyped = data.password_confirmation !== '';
    const isMatch = isConfirmTyped && data.password === data.password_confirmation;

    return (
        <form onSubmit={updatePassword}>
            <SectionCard
                icon={KeyRoundIcon}
                iconTone="gold"
                title={t('settings.password.title')}
                description={t('settings.password.description')}
                contentClassName="flex flex-col gap-5"
                footer={
                    <>
                        <p className="text-[0.8125rem] text-muted-foreground">{t('settings.password.hint')}</p>
                        <div className="flex items-center gap-3">
                            <SaveState isSaved={recentlySuccessful} label={t('settings.password.saved')} />
                            <Button type="submit" disabled={processing || data.current_password === '' || data.password === ''}>
                                {processing && <Spinner data-icon="inline-start" />}
                                {t('settings.password.save')}
                            </Button>
                        </div>
                    </>
                }
            >
                <div className="sm:max-w-[calc(50%-0.625rem)]">{passwordField('current_password', 'current-password')}</div>

                <div className="grid gap-5 sm:grid-cols-2">
                    {passwordField('password', 'new-password')}
                    <div className="flex flex-col gap-2">
                        {passwordField('password_confirmation', 'new-password')}
                        {isConfirmTyped && !errors.password_confirmation && (
                            <span aria-live="polite" className={cn('flex items-center gap-1.5 text-[0.8125rem] font-medium', isMatch ? 'text-success' : 'text-muted-foreground')}>
                                {isMatch ? <CheckIcon className="size-3.5" /> : <XIcon className="size-3.5" />}
                                {isMatch ? t('settings.password.match') : t('settings.password.mismatch')}
                            </span>
                        )}
                    </div>
                </div>

                <PasswordStrength value={data.password} />
            </SectionCard>
        </form>
    );
}
