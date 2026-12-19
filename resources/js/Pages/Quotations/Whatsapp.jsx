import ActionDialog from '@/Components/ActionDialog';
import FlashMessages from '@/Components/FlashMessages';
import { FormSection, TextareaField, TextField } from '@/Components/FormFields';
import FormShell from '@/Components/FormShell';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FieldGroup } from '@/components/ui/field';
import { useSentAt } from '@/hooks/use-sent-at';
import { useTranslation } from '@/hooks/use-translation';
import { Head, router, useForm } from '@inertiajs/react';
import { CheckIcon, CircleCheckIcon, CopyIcon, KeyRoundIcon, MessageCircleIcon, UnplugIcon } from 'lucide-react';
import { useState } from 'react';

/** The words a company can copy into WhatsApp Manager as its template's text. */
const TEMPLATE_BODY = 'Hello {{1}}, please find attached our quotation {{2}}. Thank you.';

/**
 * Connecting the company's own WhatsApp number (Meta's WhatsApp Cloud
 * API), so that sending a quotation puts its PDF straight into the
 * customer's chat. The page says whether a number is connected, takes the
 * ids, the access token and the template's name, and lists what has to be
 * prepared at Meta first. `account` is the connected number without its
 * token, which never comes back from the server; null when none is.
 */
export default function Whatsapp({ account, maxVariables }) {
    const { t } = useTranslation();
    const sentAt = useSentAt();
    const [isDisconnectOpen, setIsDisconnectOpen] = useState(false);
    const [isDisconnecting, setIsDisconnecting] = useState(false);
    const [isCopied, setIsCopied] = useState(false);
    const { data, setData, put, processing, errors } = useForm({
        phone_number_id: account?.phone_number_id ?? '',
        business_account_id: account?.business_account_id ?? '',
        access_token: '',
        template_name: account?.template_name ?? 'quotation',
        template_language: account?.template_language ?? '',
    });
    const title = t('quotations.whatsapp.title');
    const steps = ['account', 'template', 'ids', 'token'];

    const copyBody = async () => {
        await navigator.clipboard.writeText(TEMPLATE_BODY);
        setIsCopied(true);
        setTimeout(() => setIsCopied(false), 2000);
    };

    return (
        <DashboardLayout>
            <Head title={title} />

            <FormShell
                breadcrumbs={[{ label: t('quotations.title'), href: route('quotations.index') }, { label: title }]}
                title={title}
                description={t('quotations.whatsapp.description')}
                cancelHref={route('quotations.index')}
                submitLabel={t(account ? 'quotations.whatsapp.saveChanges' : 'quotations.whatsapp.connect')}
                processing={processing}
                onSubmit={() => put(route('quotation-whatsapp.update'), { preserveScroll: true, onSuccess: () => setData('access_token', '') })}
                aside={
                    <Card className="gap-5 px-(--card-spacing)">
                        <h2 className="text-base font-bold text-heading">{t('quotations.whatsapp.steps.title')}</h2>
                        <ol className="flex flex-col gap-4 text-[0.9375rem]">
                            {steps.map((step, index) => (
                                <li key={step} className="flex gap-3">
                                    <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-brand-royal ring-1 ring-brand-blue/15 dark:bg-muted dark:text-brand-cyan">
                                        {index + 1}
                                    </span>
                                    <span className="flex min-w-0 flex-col gap-2">
                                        <span className="text-pretty">{t(`quotations.whatsapp.steps.${step}`, { count: maxVariables })}</span>
                                        {step === 'template' && (
                                            <span className="flex flex-col gap-2 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200 dark:bg-muted/40 dark:ring-border">
                                                <code dir="ltr" className="text-sm break-words text-foreground">
                                                    {TEMPLATE_BODY}
                                                </code>
                                                <Button type="button" variant="outline" size="xs" onClick={copyBody} className="self-start">
                                                    {isCopied ? <CheckIcon data-icon="inline-start" className="text-success" /> : <CopyIcon data-icon="inline-start" />}
                                                    {t(isCopied ? 'quotations.actions.copied' : 'quotations.whatsapp.copyBody')}
                                                </Button>
                                            </span>
                                        )}
                                    </span>
                                </li>
                            ))}
                        </ol>
                        <p className="rounded-xl bg-amber-50 p-3 text-sm text-pretty text-amber-900 ring-1 ring-amber-200 dark:bg-muted/40 dark:text-foreground dark:ring-border">{t('quotations.whatsapp.cost')}</p>
                    </Card>
                }
            >
                <FlashMessages />

                <FormSection icon={MessageCircleIcon} title={t('quotations.whatsapp.status.title')}>
                    {account ? (
                        <div className="flex flex-wrap items-center justify-between gap-4">
                            <div className="flex min-w-0 items-start gap-3">
                                <CircleCheckIcon className="mt-0.5 size-6 shrink-0 text-success" />
                                <div className="flex min-w-0 flex-col gap-0.5">
                                    <span className="font-semibold text-heading">
                                        {t('quotations.whatsapp.status.connected')}{' '}
                                        <span dir="ltr" className="tabular-nums">
                                            {account.display_phone_number}
                                        </span>
                                    </span>
                                    <span dir="auto" className="text-sm text-muted-foreground">
                                        {account.verified_name}
                                    </span>
                                    <span className="text-sm text-muted-foreground">
                                        {t('quotations.whatsapp.status.template', { name: account.template_name, language: account.template_language, date: sentAt(account.verifiedAt) })}
                                    </span>
                                </div>
                            </div>
                            <Button type="button" variant="destructive" onClick={() => setIsDisconnectOpen(true)}>
                                <UnplugIcon data-icon="inline-start" />
                                {t('quotations.whatsapp.disconnect')}
                            </Button>
                        </div>
                    ) : (
                        <p className="text-[0.9375rem] text-pretty text-muted-foreground">{t('quotations.whatsapp.status.none')}</p>
                    )}
                </FormSection>

                <FormSection icon={KeyRoundIcon} title={t('quotations.whatsapp.form.title')} description={t('quotations.whatsapp.form.hint')}>
                    <FieldGroup>
                        <div className="grid gap-5 sm:grid-cols-2">
                            <TextField
                                id="phone_number_id"
                                dir="ltr"
                                inputMode="numeric"
                                autoComplete="off"
                                label={t('quotations.whatsapp.form.phoneNumberId')}
                                description={t('quotations.whatsapp.form.phoneNumberIdHint')}
                                placeholder="106540352242922"
                                value={data.phone_number_id}
                                onChange={(value) => setData('phone_number_id', value)}
                                error={errors.phone_number_id}
                            />
                            <TextField
                                id="business_account_id"
                                dir="ltr"
                                inputMode="numeric"
                                autoComplete="off"
                                label={t('quotations.whatsapp.form.businessAccountId')}
                                placeholder="102290129340398"
                                value={data.business_account_id}
                                onChange={(value) => setData('business_account_id', value)}
                                error={errors.business_account_id}
                            />
                        </div>
                        <TextareaField
                            id="access_token"
                            dir="ltr"
                            rows={3}
                            spellCheck={false}
                            autoComplete="off"
                            label={t('quotations.whatsapp.form.token')}
                            description={t(account ? 'quotations.whatsapp.form.tokenSaved' : 'quotations.whatsapp.form.tokenHint')}
                            placeholder={account ? '••••••••••••••••' : 'EAAG…'}
                            value={data.access_token}
                            onChange={(value) => setData('access_token', value)}
                            error={errors.access_token}
                            className="[&_textarea]:font-mono [&_textarea]:text-sm"
                        />
                        <div className="grid gap-5 sm:grid-cols-2">
                            <TextField
                                id="template_name"
                                dir="ltr"
                                autoComplete="off"
                                label={t('quotations.whatsapp.form.template')}
                                description={t('quotations.whatsapp.form.templateHint')}
                                placeholder="quotation"
                                value={data.template_name}
                                onChange={(value) => setData('template_name', value)}
                                error={errors.template_name}
                            />
                            <TextField
                                id="template_language"
                                dir="ltr"
                                autoComplete="off"
                                optional
                                label={t('quotations.whatsapp.form.language')}
                                description={t('quotations.whatsapp.form.languageHint')}
                                placeholder="en"
                                value={data.template_language}
                                onChange={(value) => setData('template_language', value)}
                                error={errors.template_language}
                            />
                        </div>
                    </FieldGroup>
                </FormSection>
            </FormShell>

            <ActionDialog
                open={isDisconnectOpen}
                onOpenChange={setIsDisconnectOpen}
                title={t('quotations.whatsapp.disconnectTitle')}
                description={t('quotations.whatsapp.disconnectHint')}
                submitLabel={t('quotations.whatsapp.disconnect')}
                destructive
                processing={isDisconnecting}
                onSubmit={() =>
                    router.delete(route('quotation-whatsapp.destroy'), {
                        onStart: () => setIsDisconnecting(true),
                        onFinish: () => {
                            setIsDisconnecting(false);
                            setIsDisconnectOpen(false);
                        },
                    })
                }
            />
        </DashboardLayout>
    );
}
