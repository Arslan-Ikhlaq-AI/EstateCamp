import { FormSection, TextareaField, TextField } from '@/Components/FormFields';
import FormShell from '@/Components/FormShell';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Card } from '@/components/ui/card';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { useTranslation } from '@/hooks/use-translation';
import { TICKET_CATEGORIES } from '@/lib/help';
import { cn } from '@/lib/utils';
import AttachFiles from '@/Pages/Help/Partials/AttachFiles';
import { Head, useForm, usePage } from '@inertiajs/react';
import { ClockIcon, MessagesSquareIcon, TicketIcon } from 'lucide-react';

/**
 * Opens a support ticket: what it is about, a short title, what happened and
 * photos of it. `page` is where the user was when they asked for help.
 */
export default function TicketCreate({ categories, category, page, maxFiles }) {
    const { t } = useTranslation();
    const { user } = usePage().props.auth;
    const { data, setData, post, processing, errors } = useForm({ category, subject: '', body: '', page, files: [] });
    const title = t('help.tickets.open');

    return (
        <DashboardLayout>
            <Head title={title} />
            <FormShell
                breadcrumbs={[{ label: t('help.title'), href: route('help') }, { label: title }]}
                title={title}
                description={t('help.form.description')}
                cancelHref={route('help')}
                submitLabel={t('help.form.send')}
                processing={processing}
                onSubmit={() => post(route('support.store'))}
                aside={
                    <Card className="gap-5 px-(--card-spacing)">
                        <h2 className="text-base font-bold text-heading">{t('help.form.next.title')}</h2>
                        <ul className="flex flex-col gap-4 text-[0.9375rem]">
                            <li className="flex gap-3">
                                <TicketIcon className="mt-0.5 size-5 shrink-0 text-brand-royal dark:text-brand-cyan" />
                                {t('help.form.next.number')}
                            </li>
                            <li className="flex gap-3">
                                <ClockIcon className="mt-0.5 size-5 shrink-0 text-brand-royal dark:text-brand-cyan" />
                                {t('help.form.next.answer', { email: user.email })}
                            </li>
                            <li className="flex gap-3">
                                <MessagesSquareIcon className="mt-0.5 size-5 shrink-0 text-brand-royal dark:text-brand-cyan" />
                                {t('help.form.next.reply')}
                            </li>
                        </ul>
                    </Card>
                }
            >
                <FormSection icon={TicketIcon} title={t('help.form.section')} description={t('help.form.sectionHint')}>
                    <FieldGroup>
                        <Field>
                            <FieldLabel id="category-label">{t('help.form.about')}</FieldLabel>
                            <div role="radiogroup" aria-labelledby="category-label" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                                {categories.map((option) => {
                                    const Icon = TICKET_CATEGORIES[option];
                                    const isChosen = data.category === option;

                                    return (
                                        <label
                                            key={option}
                                            className={cn(
                                                'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl px-2 py-4 text-center text-sm font-semibold ring-1 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
                                                isChosen
                                                    ? 'bg-brand-royal text-white ring-brand-royal'
                                                    : 'text-slate-700 ring-slate-200 hover:bg-blue-50 hover:ring-brand-blue/30 dark:text-foreground dark:ring-white/10 dark:hover:bg-white/5',
                                            )}
                                        >
                                            <input type="radio" name="category" value={option} checked={isChosen} onChange={() => setData('category', option)} className="sr-only" />
                                            <Icon className="size-6" />
                                            {t(`help.tickets.categories.${option}`)}
                                        </label>
                                    );
                                })}
                            </div>
                            <FieldError>{errors.category}</FieldError>
                        </Field>
                        <TextField
                            id="subject"
                            label={t('help.form.subject')}
                            placeholder={t('help.form.subjectPlaceholder')}
                            maxLength={160}
                            value={data.subject}
                            onChange={(subject) => setData('subject', subject)}
                            error={errors.subject}
                        />
                        <TextareaField
                            id="body"
                            label={t('help.form.body')}
                            placeholder={t('help.form.bodyPlaceholder')}
                            rows={7}
                            maxLength={5000}
                            value={data.body}
                            onChange={(body) => setData('body', body)}
                            error={errors.body}
                        />
                        <Field>
                            <FieldLabel>{t('help.form.photos')}</FieldLabel>
                            <FieldDescription>{t('help.form.photosHint', { count: maxFiles })}</FieldDescription>
                            <AttachFiles files={data.files} onChange={(files) => setData('files', files)} max={maxFiles} errors={errors} />
                        </Field>
                        {data.page && (
                            <p className="text-sm text-muted-foreground">
                                {t('help.form.page')} <span dir="auto" className="font-semibold text-foreground">{data.page}</span>
                            </p>
                        )}
                    </FieldGroup>
                </FormSection>
            </FormShell>
        </DashboardLayout>
    );
}
