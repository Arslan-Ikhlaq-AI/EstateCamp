import { SectionCard } from '@/Components/DetailCards';
import PasswordInput from '@/Components/PasswordInput';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { useTranslation } from '@/hooks/use-translation';
import { useForm } from '@inertiajs/react';
import { TriangleAlertIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';

export default function DeleteUserForm() {
    const { t } = useTranslation();
    const [isConfirming, setIsConfirming] = useState(false);

    const { data, setData, delete: destroy, processing, reset, errors, clearErrors } = useForm({
        password: '',
    });

    const changeOpen = (open) => {
        setIsConfirming(open);

        if (!open) {
            clearErrors();
            reset();
        }
    };

    const deleteUser = (event) => {
        event.preventDefault();

        destroy(route('profile.destroy'), {
            preserveScroll: true,
            onSuccess: () => changeOpen(false),
            onError: () => document.getElementById('delete-password')?.focus(),
            onFinish: () => reset(),
        });
    };

    return (
        <SectionCard
            icon={Trash2Icon}
            iconTone="red"
            title={t('settings.delete.title')}
            description={t('settings.delete.description')}
            className="ring-destructive/20"
            footer={
                <>
                    <span />
                    <Dialog open={isConfirming} onOpenChange={changeOpen}>
                        <DialogTrigger render={<Button variant="destructive" />}>
                            <Trash2Icon data-icon="inline-start" />
                            {t('settings.delete.button')}
                        </DialogTrigger>

                        <DialogContent>
                            <form onSubmit={deleteUser} className="flex flex-col gap-6">
                                <DialogHeader>
                                    <DialogTitle>{t('settings.delete.confirmTitle')}</DialogTitle>
                                    <DialogDescription>{t('settings.delete.confirmDescription')}</DialogDescription>
                                </DialogHeader>

                                <Field data-invalid={errors.password ? true : undefined}>
                                    <FieldLabel htmlFor="delete-password">{t('settings.delete.password')}</FieldLabel>
                                    <PasswordInput
                                        id="delete-password"
                                        name="password"
                                        toggleLabel={t('settings.password.show')}
                                        value={data.password}
                                        onChange={(event) => setData('password', event.target.value)}
                                        autoComplete="current-password"
                                        aria-invalid={Boolean(errors.password)}
                                        aria-describedby={errors.password ? 'delete-password-error' : undefined}
                                    />
                                    <FieldError id="delete-password-error">{errors.password}</FieldError>
                                </Field>

                                <DialogFooter>
                                    <DialogClose render={<Button variant="outline" type="button" />}>{t('settings.delete.cancel')}</DialogClose>
                                    <Button type="submit" variant="destructive" disabled={processing}>
                                        {processing && <Spinner data-icon="inline-start" />}
                                        {t('settings.delete.confirm')}
                                    </Button>
                                </DialogFooter>
                            </form>
                        </DialogContent>
                    </Dialog>
                </>
            }
        >
            <Alert variant="destructive">
                <TriangleAlertIcon />
                <AlertDescription>{t('settings.delete.warning')}</AlertDescription>
            </Alert>
        </SectionCard>
    );
}
