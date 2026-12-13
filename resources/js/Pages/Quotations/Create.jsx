import { SectionCard } from '@/Components/DetailCards';
import { MoneyField, SelectField, TextareaField, TextField } from '@/Components/FormFields';
import { FormActions } from '@/Components/FormShell';
import PageHeader from '@/Components/PageHeader';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from '@/components/ui/input-group';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, Link, usePage } from '@inertiajs/react';
import { CheckIcon, EyeIcon, FileTextIcon, ListPlusIcon, MailIcon, PlusIcon, SaveIcon, SendIcon, SettingsIcon, SparklesIcon, Trash2Icon, UsersRoundIcon } from 'lucide-react';
import { useState } from 'react';
import PreviewDialog from './Partials/PreviewDialog';
import { QUOTATION_TYPES } from './Partials/QuotationBadges';
import QuotationDocument, { useDefaultMessage } from './Partials/QuotationDocument';
import { AUDIENCE_SEGMENTS, SAMPLE_CURRENCY, SAMPLE_PROPERTIES, dayFromToday } from './Partials/sample-quotations';

const TYPES = ['client', 'landlord', 'marketing'];

let nextLineId = 1;

const line = (description, detail, quantity, rate) => ({ id: nextLineId++, description, detail, quantity, rate });

/**
 * Each kind starts filled in with sample details, so the preview shows a
 * whole quotation straight away; switching kind keeps what was typed in each.
 */
const STARTING_FORMS = {
    client: () => ({
        recipient: { name: 'Bluewave Logistics', contact: 'Daniel Pereira', email: 'daniel.p@bluewave.example', phone: '+971 56 702 3318' },
        property: 'Mussafah Camp',
        title: 'Accommodation for 72 staff in Mussafah',
        lines: [line('Dormitory room, sleeps 8', 'Block 2, ground floor, with an attached washroom', 9, 3900), line('Housekeeping and security', 'Daily cleaning, guards around the clock', 1, 0)],
        period: 'month',
        termMonths: 12,
        paymentsPerYear: 4,
        deposit: 35100,
        validFor: 14,
        message: null,
        options: { acceptOnline: true, tellMeOnOpen: true, remind: true },
    }),
    landlord: () => ({
        recipient: { name: 'Khalid Al Suwaidi', contact: 'Khalid Al Suwaidi', email: 'khalid.suwaidi@example.ae', phone: '+971 55 230 9914' },
        property: 'Building 4, Al Quoz Industrial 3',
        title: 'Five-year lease of Building 4',
        lines: [line('Annual rent for the whole building', 'Ground + 2, 64 rooms and 4 shops', 1, 1450000), line('Building maintenance and AMCs', 'Taken on by us for the whole lease', 1, 0)],
        period: 'year',
        termMonths: 60,
        paymentsPerYear: 4,
        deposit: 72500,
        rentFreeMonths: 2,
        validFor: 21,
        message: null,
        options: { acceptOnline: true, tellMeOnOpen: true, remind: false },
    }),
    marketing: () => ({
        recipient: { name: '', contact: null, email: null },
        segments: ['construction', 'facilities'],
        property: 'All camps',
        title: 'Winter rates for worker accommodation',
        lines: [
            line('Dormitory room, sleeps 8', 'Air-conditioned, attached washroom', null, 3400),
            line('Shared room, sleeps 4', 'For foremen and technicians', null, 2600),
            line('Supervisor room, sleeps 2', 'With a kitchenette', null, 2200),
        ],
        period: 'month',
        validFor: 30,
        message: null,
        options: { acceptOnline: true, tellMeOnOpen: true, remind: false },
    }),
};

/**
 * Writing a new quotation: choose who it is for (a landlord, a company, or
 * prospects for a marketing offer), fill in the offer, and see it as the
 * reader will beside the form. `?type=` picks the kind. A preview: saving
 * and sending explain what they will do once quotations have a backend.
 */
export default function Create() {
    const { t, formatNumber } = useTranslation();
    const [type, setType] = useState(() => {
        const requested = new URLSearchParams(window.location.search).get('type');

        return TYPES.includes(requested) ? requested : 'client';
    });
    const [forms, setForms] = useState(() => Object.fromEntries(TYPES.map((key) => [key, STARTING_FORMS[key]()])));
    const [previewAction, setPreviewAction] = useState(null);
    const defaultMessage = useDefaultMessage();
    const { auth } = usePage().props;
    const form = forms[type];
    const isMarketing = type === 'marketing';
    const isLease = type === 'landlord';
    const title = t('quotations.create.title');

    const update = (changes) => setForms((all) => ({ ...all, [type]: { ...all[type], ...changes } }));
    const updateRecipient = (key) => (value) => update({ recipient: { ...form.recipient, [key]: value } });
    const audienceSize = AUDIENCE_SEGMENTS.filter((segment) => form.segments?.includes(segment.key)).reduce((total, segment) => total + segment.count, 0);
    const message = form.message ?? defaultMessage(type, { contact: form.recipient.contact, property: form.property });

    const segmentLabel = (segment) => t(`quotations.create.segments.${segment.key}`);
    const chosenSegments = AUDIENCE_SEGMENTS.filter((segment) => form.segments?.includes(segment.key)).map(segmentLabel);

    const toggleSegment = (key) => update({ segments: form.segments.includes(key) ? form.segments.filter((other) => other !== key) : [...form.segments, key] });

    const preview = {
        ...form,
        type,
        number: t('quotations.create.newNumber'),
        status: 'draft',
        message,
        preparedBy: auth.user.name,
        createdOn: dayFromToday(0),
        sentOn: null,
        validUntil: dayFromToday(form.validFor),
        recipient: isMarketing ? { name: chosenSegments.join(', ') || t('quotations.create.audience.none') } : form.recipient,
        audienceSize,
    };

    return (
        <DashboardLayout>
            <Head title={title} />

            <PageHeader
                breadcrumbs={[{ label: t('quotations.title'), href: route('quotations.index') }, { label: title }]}
                title={title}
                badge={
                    <Badge variant="warning" className="h-7 rounded-lg px-2.5 text-[0.8125rem]">
                        <SparklesIcon data-icon="inline-start" />
                        {t('quotations.sampleData')}
                    </Badge>
                }
                description={t('quotations.create.description')}
            />

            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    setPreviewAction(t('quotations.actions.send'));
                }}
                className="flex flex-1 flex-col gap-6"
            >
                <fieldset className="flex flex-col gap-3">
                    <legend className="mb-3 font-heading text-base font-semibold">{t('quotations.create.kind')}</legend>
                    <div role="radiogroup" aria-label={t('quotations.create.kind')} className="grid gap-3 md:grid-cols-3">
                        {TYPES.map((key) => {
                            const { icon: Icon, solid } = QUOTATION_TYPES[key];
                            const isChosen = key === type;

                            return (
                                <button
                                    key={key}
                                    type="button"
                                    role="radio"
                                    aria-checked={isChosen}
                                    onClick={() => setType(key)}
                                    className={cn(
                                        'relative flex items-start gap-3.5 rounded-xl bg-card p-4 text-start shadow-(--card-shadow) ring-1 ring-foreground/[0.07] transition-[box-shadow,translate] duration-200 outline-none hover:-translate-y-0.5 hover:shadow-(--overlay-shadow) focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:hover:translate-y-0 lg:p-5',
                                        isChosen && 'ring-2 ring-brand-cyan',
                                    )}
                                >
                                    <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl bg-linear-to-br shadow-md inset-ring inset-ring-white/25 rtl:bg-linear-to-bl', solid)}>
                                        <Icon className="size-5" />
                                    </span>
                                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                                        <span className="font-heading text-[0.9375rem] font-semibold">{t(`quotations.types.${key}.short`)}</span>
                                        <span className="text-[0.8125rem] text-pretty text-muted-foreground">{t(`quotations.types.${key}.explain`)}</span>
                                    </span>
                                    <span
                                        aria-hidden="true"
                                        className={cn(
                                            'flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                                            isChosen ? 'border-brand-cyan bg-brand-cyan text-brand-navy' : 'border-input bg-surface',
                                        )}
                                    >
                                        {isChosen && <CheckIcon className="size-3.5" strokeWidth={3} />}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </fieldset>

                <div className="grid items-start gap-6 xl:grid-cols-2">
                    <div className="flex min-w-0 flex-col gap-6">
                        {isMarketing ? (
                            <SectionCard title={t('quotations.create.audience.title')} description={t('quotations.create.audience.description')} icon={UsersRoundIcon}>
                                <div className="flex flex-col gap-4">
                                    <div role="group" aria-label={t('quotations.create.audience.title')} className="flex flex-wrap gap-2">
                                        {AUDIENCE_SEGMENTS.map((segment) => {
                                            const isOn = form.segments.includes(segment.key);

                                            return (
                                                <button
                                                    key={segment.key}
                                                    type="button"
                                                    aria-pressed={isOn}
                                                    onClick={() => toggleSegment(segment.key)}
                                                    className="flex h-9 items-center gap-2 rounded-full border bg-surface px-3.5 text-[0.875rem] font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-violet-500/50 aria-pressed:bg-violet-500/10 aria-pressed:text-violet-700 dark:aria-pressed:text-violet-300"
                                                >
                                                    {isOn && <CheckIcon className="size-3.5" />}
                                                    {segmentLabel(segment)}
                                                    <span className="text-xs tabular-nums opacity-60">{formatNumber(segment.count)}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <p className="flex items-center gap-2 rounded-xl bg-violet-500/[0.07] px-3.5 py-2.5 text-[0.875rem] ring-1 ring-violet-500/15">
                                        <MailIcon className="size-4 text-violet-600 dark:text-violet-400" />
                                        {audienceSize > 0 ? t('quotations.create.audience.reach', { count: audienceSize }) : t('quotations.create.audience.pickOne')}
                                    </p>
                                </div>
                            </SectionCard>
                        ) : (
                            <SectionCard
                                title={t(`quotations.create.recipient.${type}`)}
                                description={t(`quotations.create.recipient.${type}Description`)}
                                icon={QUOTATION_TYPES[type].icon}
                                iconTone={isLease ? 'gold' : 'brand'}
                            >
                                <FieldGroup className="grid gap-4 sm:grid-cols-2">
                                    <TextField
                                        id="recipient-name"
                                        label={isLease ? t('quotations.create.fields.landlord') : t('quotations.create.fields.company')}
                                        value={form.recipient.name}
                                        onChange={updateRecipient('name')}
                                    />
                                    <TextField id="recipient-contact" label={t('quotations.create.fields.contact')} value={form.recipient.contact} onChange={updateRecipient('contact')} />
                                    <TextField id="recipient-email" type="email" dir="ltr" label={t('quotations.create.fields.email')} value={form.recipient.email} onChange={updateRecipient('email')} />
                                    <TextField id="recipient-phone" type="tel" dir="ltr" label={t('quotations.create.fields.phone')} value={form.recipient.phone} onChange={updateRecipient('phone')} optional />
                                </FieldGroup>
                            </SectionCard>
                        )}

                        <SectionCard title={t('quotations.create.offer.title')} description={t(`quotations.create.offer.${type}`)} icon={FileTextIcon} iconTone="navy">
                            <FieldGroup className="gap-5">
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <TextField id="quotation-title" label={t('quotations.create.fields.title')} value={form.title} onChange={(value) => update({ title: value })} className="sm:col-span-2" />
                                    {isLease ? (
                                        <TextField id="quotation-building" label={t('quotations.create.fields.building')} value={form.property} onChange={(value) => update({ property: value })} className="sm:col-span-2" />
                                    ) : (
                                        <SelectField
                                            id="quotation-property"
                                            label={t('quotations.create.fields.property')}
                                            value={form.property}
                                            onChange={(value) => update({ property: value })}
                                            items={[...(isMarketing ? [{ value: 'All camps', label: t('quotations.create.allCamps') }] : []), ...SAMPLE_PROPERTIES.map((name) => ({ value: name, label: name }))]}
                                            className="sm:col-span-2"
                                        />
                                    )}
                                </div>

                                <LineItems lines={form.lines} onChange={(lines) => update({ lines })} isRateCard={isMarketing} period={form.period} />

                                <div className="grid gap-4 sm:grid-cols-2">
                                    {!isMarketing && (
                                        <>
                                            <SelectField
                                                id="quotation-term"
                                                label={isLease ? t('quotations.document.leaseTerm') : t('quotations.document.term')}
                                                value={String(form.termMonths)}
                                                onChange={(value) => update({ termMonths: Number(value) })}
                                                items={(isLease ? [12, 24, 36, 60, 120] : [3, 6, 12, 24, 36]).map((months) => ({
                                                    value: String(months),
                                                    label: months % 12 === 0 ? t('quotations.document.years', { count: months / 12 }) : t('quotations.document.months', { count: months }),
                                                }))}
                                            />
                                            <SelectField
                                                id="quotation-payments"
                                                label={t('quotations.document.payments')}
                                                value={String(form.paymentsPerYear)}
                                                onChange={(value) => update({ paymentsPerYear: Number(value) })}
                                                items={[1, 2, 3, 4, 6, 12].map((count) => ({
                                                    value: String(count),
                                                    label: count === 12 ? t('quotations.document.monthly') : t('quotations.document.chequesAYear', { count }),
                                                }))}
                                            />
                                            <MoneyField
                                                id="quotation-deposit"
                                                label={t('quotations.document.deposit')}
                                                currency={SAMPLE_CURRENCY}
                                                value={form.deposit}
                                                onChange={(value) => update({ deposit: Number(value) || 0 })}
                                                optional
                                            />
                                        </>
                                    )}
                                    {isLease && (
                                        <SelectField
                                            id="quotation-rent-free"
                                            label={t('quotations.document.rentFree')}
                                            value={String(form.rentFreeMonths)}
                                            onChange={(value) => update({ rentFreeMonths: Number(value) })}
                                            items={[0, 1, 2, 3, 4, 6].map((months) => ({ value: String(months), label: months === 0 ? t('quotations.create.none') : t('quotations.document.months', { count: months }) }))}
                                        />
                                    )}
                                    <SelectField
                                        id="quotation-valid-for"
                                        label={t('quotations.create.fields.validFor')}
                                        value={String(form.validFor)}
                                        onChange={(value) => update({ validFor: Number(value) })}
                                        items={[7, 14, 21, 30, 45].map((days) => ({ value: String(days), label: t('quotations.create.days', { count: days }) }))}
                                    />
                                </div>
                            </FieldGroup>
                        </SectionCard>

                        <SectionCard title={t('quotations.create.message.title')} description={t('quotations.create.message.description')} icon={MailIcon} iconTone="green">
                            <TextareaField id="quotation-message" label={t('quotations.create.message.label')} value={message} onChange={(value) => update({ message: value })} rows={6} dir="auto" />
                        </SectionCard>

                        <SectionCard title={t('quotations.create.options.title')} icon={SettingsIcon} iconTone="orange">
                            <FieldGroup className="gap-4">
                                {['acceptOnline', 'tellMeOnOpen', 'remind'].map((key) => (
                                    <Field key={key} orientation="horizontal">
                                        <Checkbox
                                            id={`option-${key}`}
                                            checked={form.options[key]}
                                            onCheckedChange={(checked) => update({ options: { ...form.options, [key]: Boolean(checked) } })}
                                        />
                                        <div className="flex flex-col gap-0.5">
                                            <FieldLabel htmlFor={`option-${key}`}>{t(`quotations.create.options.${isMarketing ? `${key}Marketing` : key}`)}</FieldLabel>
                                            <FieldDescription>{t(`quotations.create.options.${isMarketing ? `${key}MarketingHint` : `${key}Hint`}`)}</FieldDescription>
                                        </div>
                                    </Field>
                                ))}
                            </FieldGroup>
                        </SectionCard>
                    </div>

                    <aside aria-label={t('quotations.create.preview.label')} className="flex min-w-0 flex-col gap-3 xl:sticky xl:top-[5.75rem]">
                        <div className="flex items-center justify-between gap-3">
                            <p className="flex items-center gap-2 font-heading text-[0.9375rem] font-semibold">
                                <EyeIcon className="size-4 text-brand-ink" />
                                {t('quotations.create.preview.title')}
                            </p>
                            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <span aria-hidden="true" className="size-2 rounded-full bg-success motion-safe:animate-pulse" />
                                {t('quotations.create.preview.live')}
                            </span>
                        </div>
                        <div className="rounded-2xl bg-[color-mix(in_oklab,var(--muted)_80%,var(--background))] p-3 ring-1 ring-foreground/[0.06] sm:p-5 xl:max-h-[calc(100svh-12.5rem)] xl:overflow-y-auto">
                            <QuotationDocument quotation={preview} currency={SAMPLE_CURRENCY} compact />
                        </div>
                    </aside>
                </div>

                <FormActions>
                    <Button variant="outline" nativeButton={false} render={<Link href={route('quotations.index')} />}>
                        {t('leasing.common.cancel')}
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setPreviewAction(t('quotations.actions.saveDraft'))}>
                        <SaveIcon data-icon="inline-start" />
                        {t('quotations.actions.saveDraft')}
                    </Button>
                    <Button type="submit" variant="brand">
                        <SendIcon data-icon="inline-start" className="rtl:-scale-x-100" />
                        {isMarketing ? t('quotations.actions.sendToMany', { count: audienceSize }) : t('quotations.actions.send')}
                    </Button>
                </FormActions>
            </form>

            <PreviewDialog action={previewAction} onClose={() => setPreviewAction(null)} />
        </DashboardLayout>
    );
}

/**
 * What the quotation offers, line by line: what it is, an optional detail,
 * how many and at what rate, with the line's amount and the total below.
 * A rate card (`isRateCard`) has rates only.
 */
function LineItems({ lines, onChange, isRateCard, period }) {
    const { t, formatCurrency } = useTranslation();
    const total = lines.reduce((sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.rate) || 0), 0);
    const columns = isRateCard ? 'sm:grid-cols-[minmax(0,1fr)_9rem_2.25rem]' : 'sm:grid-cols-[minmax(0,1fr)_4.5rem_8.5rem_6.5rem_2.25rem]';

    const change = (id, key, value) => onChange(lines.map((item) => (item.id === id ? { ...item, [key]: value } : item)));

    return (
        <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium">{isRateCard ? t('quotations.create.lines.rateCard') : t('quotations.create.lines.title')}</p>
            </div>

            <div className={cn('hidden gap-2 px-1 text-xs font-medium text-muted-foreground sm:grid', columns)}>
                <span>{t('quotations.document.columns.item')}</span>
                {!isRateCard && <span className="text-end">{t('quotations.document.columns.quantity')}</span>}
                <span className="text-end">{isRateCard ? t('quotations.create.lines.fromRate', { period: t(`quotations.per.${period}`) }) : t('quotations.document.columns.rate')}</span>
                {!isRateCard && <span className="text-end">{t('quotations.document.columns.amount')}</span>}
                <span />
            </div>

            <ul className="flex flex-col gap-3">
                {lines.map((item, index) => (
                    <li
                        key={item.id}
                        className={cn('grid grid-cols-1 items-start gap-x-2 gap-y-1.5 rounded-xl border bg-muted/30 p-2.5 sm:border-0 sm:bg-transparent sm:p-0', columns)}
                    >
                        <Input
                            aria-label={t('quotations.create.lines.description', { number: index + 1 })}
                            value={item.description}
                            onChange={(event) => change(item.id, 'description', event.target.value)}
                            placeholder={t('quotations.create.lines.descriptionPlaceholder')}
                            dir="auto"
                        />
                        {/* Second row under the line, as wide as everything but the remove button. */}
                        <Input
                            aria-label={t('quotations.create.lines.detail', { number: index + 1 })}
                            value={item.detail}
                            onChange={(event) => change(item.id, 'detail', event.target.value)}
                            placeholder={t('quotations.create.lines.detailPlaceholder')}
                            className="h-8 text-[0.8125rem] sm:col-[1/-2] sm:row-start-2"
                            dir="auto"
                        />
                        {!isRateCard && (
                            <Input
                                type="number"
                                min={0}
                                inputMode="numeric"
                                aria-label={t('quotations.create.lines.quantity', { number: index + 1 })}
                                value={item.quantity ?? ''}
                                onChange={(event) => change(item.id, 'quantity', event.target.value)}
                                className="text-end tabular-nums"
                            />
                        )}
                        <InputGroup>
                            <InputGroupAddon>
                                <InputGroupText className="text-xs">{SAMPLE_CURRENCY}</InputGroupText>
                            </InputGroupAddon>
                            <InputGroupInput
                                type="number"
                                min={0}
                                inputMode="decimal"
                                aria-label={t('quotations.create.lines.rate', { number: index + 1 })}
                                value={item.rate ?? ''}
                                onChange={(event) => change(item.id, 'rate', event.target.value)}
                                className="text-end tabular-nums"
                            />
                        </InputGroup>
                        {!isRateCard && (
                            <span className="flex h-9 items-center justify-end text-[0.875rem] font-semibold tabular-nums">
                                {Number(item.rate) > 0 ? formatCurrency((Number(item.quantity) || 0) * Number(item.rate), SAMPLE_CURRENCY) : t('quotations.document.included')}
                            </span>
                        )}
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            disabled={lines.length === 1}
                            onClick={() => onChange(lines.filter((other) => other.id !== item.id))}
                            aria-label={t('quotations.create.lines.remove', { number: index + 1 })}
                            className="mt-0.5 justify-self-end text-muted-foreground hover:text-destructive"
                        >
                            <Trash2Icon />
                        </Button>
                    </li>
                ))}
            </ul>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                <Button type="button" variant="outline" size="sm" onClick={() => onChange([...lines, line('', '', isRateCard ? null : 1, '')])}>
                    {isRateCard ? <PlusIcon data-icon="inline-start" /> : <ListPlusIcon data-icon="inline-start" />}
                    {t('quotations.create.lines.add')}
                </Button>
                {!isRateCard && (
                    <p className="flex items-baseline gap-2 text-[0.875rem]">
                        <span className="text-muted-foreground">{t(`quotations.document.total.${period}`)}</span>
                        <span className="font-heading text-lg font-bold tabular-nums">{formatCurrency(total, SAMPLE_CURRENCY)}</span>
                    </p>
                )}
            </div>
        </div>
    );
}
