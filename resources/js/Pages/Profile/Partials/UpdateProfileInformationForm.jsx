import { SectionCard } from '@/Components/DetailCards';
import InputIcon from '@/Components/InputIcon';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { InputGroup, InputGroupInput } from '@/components/ui/input-group';
import { Spinner } from '@/components/ui/spinner';
import { useTranslation } from '@/hooks/use-translation';
import { Link, useForm, usePage } from '@inertiajs/react';
import { AtSignIcon, CheckIcon, MailWarningIcon, UserRoundIcon } from 'lucide-react';

/**
 * Shown while a form saves, and briefly once it has saved.
 */
export function SaveState({ isSaved, label }) {
    if (!isSaved) {
        return null;
    }

    return (
        <span role="status" className="flex items-center gap-1.5 text-sm font-medium text-success animate-in fade-in">
            <CheckIcon className="size-4" />
            {label}
        </span>
    );
}

export default function UpdateProfileInformationForm({ mustVerifyEmail, status }) {
    const { t } = useTranslation();
    const user = usePage().props.auth.user;

    const { data, setData, patch, errors, processing, recentlySuccessful, isDirty } = useForm({
        name: user.name,
        email: user.email,
    });

    const submit = (event) => {
        event.preventDefault();

        patch(route('profile.update'), { preserveScroll: true });
    };

    const fields = [
        { name: 'name', icon: UserRoundIcon, type: 'text', autoComplete: 'name' },
        { name: 'email', icon: AtSignIcon, type: 'email', autoComplete: 'username' },
    ];

    return (
        <form onSubmit={submit}>
            <SectionCard
                icon={UserRoundIcon}
                title={t('settings.profile.title')}
                description={t('settings.profile.description')}
                contentClassName="flex flex-col gap-5"
                footer={
                    <>
                        <p className="text-[0.8125rem] text-muted-foreground">{t('settings.profile.hint')}</p>
                        <div className="flex items-center gap-3">
                            <SaveState isSaved={recentlySuccessful} label={t('settings.profile.saved')} />
                            <Button type="submit" disabled={processing || !isDirty}>
                                {processing && <Spinner data-icon="inline-start" />}
                                {t('settings.profile.save')}
                            </Button>
                        </div>
                    </>
                }
            >
                <div className="grid gap-5 sm:grid-cols-2">
                    {fields.map((field) => (
                        <Field key={field.name} data-invalid={errors[field.name] ? true : undefined}>
                            <FieldLabel htmlFor={field.name}>{t(`settings.profile.${field.name}`)}</FieldLabel>
                            <InputGroup>
                                <InputGroupInput
                                    id={field.name}
                                    type={field.type}
                                    dir="auto"
                                    value={data[field.name]}
                                    onChange={(event) => setData(field.name, event.target.value)}
                                    required
                                    autoComplete={field.autoComplete}
                                    aria-invalid={Boolean(errors[field.name])}
                                    aria-describedby={errors[field.name] ? `${field.name}-error` : undefined}
                                />
                                <InputIcon icon={field.icon} />
                            </InputGroup>
                            <FieldError id={`${field.name}-error`}>{errors[field.name]}</FieldError>
                        </Field>
                    ))}
                </div>

                {mustVerifyEmail && user.email_verified_at === null && (
                    <Alert>
                        <MailWarningIcon />
                        <AlertDescription className="flex flex-col items-start gap-1">
                            {t('settings.profile.unverified')}
                            <Link href={route('verification.send')} method="post" as="button" className="font-medium text-brand-ink underline-offset-4 hover:underline">
                                {t('settings.profile.resend')}
                            </Link>
                            {status === 'verification-link-sent' && <span className="font-medium text-success">{t('settings.profile.verificationSent')}</span>}
                        </AlertDescription>
                    </Alert>
                )}
            </SectionCard>
        </form>
    );
}
