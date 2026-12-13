import { FormSection, SelectField, TextareaField, TextField } from '@/Components/FormFields';
import FormShell from '@/Components/FormShell';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Progress } from '@/components/ui/progress';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, useForm } from '@inertiajs/react';
import { FileSignatureIcon, IdCardIcon, InfoIcon, NotebookPenIcon, PlusIcon, Trash2Icon, TriangleAlertIcon, UsersIcon } from 'lucide-react';
import AgreementPicker from './Partials/AgreementPicker';

const PERSON_FIELDS = ['full_name', 'id_type', 'id_number', 'nationality', 'phone', 'employee_number'];

const emptyPerson = () => ({ full_name: '', id_type: 'passport', id_number: '', nationality: '', phone: '', employee_number: '' });

// A row nobody typed into (the ID type has a default, so it doesn't count).
const isBlank = (person) => PERSON_FIELDS.filter((field) => field !== 'id_type').every((field) => String(person[field] ?? '').trim() === '');

/**
 * The chosen agreement at a glance: its client and property, how many of
 * its people have a name, and how many will after saving.
 */
function AgreementSummary({ agreement, adding = 0 }) {
    const { t, formatNumber } = useTranslation();
    const left = Math.max(0, agreement.people - agreement.placed);
    const after = Math.min(agreement.people, agreement.placed + adding);

    return (
        <div className="flex flex-col gap-3 rounded-lg border bg-muted/40 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <span className="font-medium" dir="auto">
                    {agreement.client ?? t(`leasing.occupants.kinds.${agreement.kind}`)}
                </span>
                <span className="text-sm text-muted-foreground" dir="auto">
                    {agreement.properties.join(', ')}
                </span>
            </div>
            <Progress value={agreement.people > 0 ? (after / agreement.people) * 100 : 0} aria-label={t('leasing.occupants.form.agreement.people')} />
            <dl className="grid grid-cols-3 gap-3 text-sm">
                <div className="flex flex-col">
                    <dt className="text-xs text-muted-foreground">{t('leasing.occupants.form.agreement.people')}</dt>
                    <dd className="font-medium tabular-nums">{t('leasing.occupants.form.agreement.peopleValue', { placed: formatNumber(agreement.placed), people: formatNumber(agreement.people) })}</dd>
                </div>
                <div className="flex flex-col">
                    <dt className="text-xs text-muted-foreground">{t('leasing.occupants.form.agreement.left')}</dt>
                    <dd className={cn('font-medium tabular-nums', left === 0 && 'text-warning')}>{formatNumber(left)}</dd>
                </div>
                {adding > 0 && (
                    <div className="flex flex-col">
                        <dt className="text-xs text-muted-foreground">{t('leasing.occupants.form.agreement.after')}</dt>
                        <dd className="font-medium text-brand-ink tabular-nums">{t('leasing.occupants.form.agreement.peopleValue', { placed: formatNumber(after), people: formatNumber(agreement.people) })}</dd>
                    </div>
                )}
            </dl>
        </div>
    );
}

/**
 * One person to add: a numbered row with the name first and wide, then
 * their ID and the rest, each field labelled so it reads without a header.
 */
function PersonRow({ index, person, idTypes, errors, onChange, onRemove, canRemove }) {
    const { t } = useTranslation();
    const bind = (field) => ({
        id: `people_${index}_${field}`,
        value: person[field],
        onChange: (value) => onChange({ ...person, [field]: value }),
        error: errors[`people.${index}.${field}`],
    });

    return (
        <li className="relative flex gap-3 rounded-xl border bg-card p-3 sm:p-4">
            <span aria-hidden className="mt-7 flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-cyan/10 text-xs font-semibold text-brand-ink tabular-nums">
                {index + 1}
            </span>
            <FieldGroup className="grid min-w-0 flex-1 grid-cols-2 gap-3 sm:grid-cols-12">
                <TextField
                    {...bind('full_name')}
                    label={t('leasing.occupants.form.fields.fullName')}
                    dir="auto"
                    autoComplete="off"
                    className="col-span-2 sm:col-span-6"
                />
                <SelectField
                    {...bind('id_type')}
                    label={t('leasing.occupants.form.fields.idType')}
                    items={idTypes.map((type) => ({ value: type, label: t(`leasing.idTypes.${type}`) }))}
                    className="sm:col-span-3"
                />
                <TextField {...bind('id_number')} label={t('leasing.occupants.form.fields.idNumber')} inputClassName="font-mono" autoComplete="off" className="sm:col-span-3" />
                <TextField {...bind('nationality')} label={t('leasing.occupants.form.fields.nationality')} dir="auto" className="sm:col-span-4" />
                <TextField {...bind('phone')} label={t('leasing.occupants.form.fields.phone')} type="tel" inputMode="tel" className="sm:col-span-4" />
                <TextField {...bind('employee_number')} label={t('leasing.occupants.form.fields.employeeNumber')} inputClassName="font-mono" className="sm:col-span-4" />
            </FieldGroup>
            {canRemove && (
                <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="absolute end-2 top-2 text-muted-foreground hover:text-destructive"
                    aria-label={t('leasing.occupants.form.people.remove', { number: index + 1 })}
                    onClick={onRemove}
                >
                    <Trash2Icon />
                </Button>
            )}
        </li>
    );
}

/**
 * Adding the people who live under a client contract or short-term rental:
 * choose it once, then one row per person, up to its places left. Rows left
 * empty are skipped. Editing changes one person's details and where they live.
 *
 * @param {{ occupant: ?object, agreements: Array<object>, chosenAgreement: ?string, returnToAgreement: boolean, idTypes: string[], maxPeople: number }} props
 */
export default function Form({ occupant, agreements, chosenAgreement, returnToAgreement, idTypes, maxPeople }) {
    return occupant ? <EditForm occupant={occupant} agreements={agreements} idTypes={idTypes} /> : <AddForm agreements={agreements} chosenAgreement={chosenAgreement} returnToAgreement={returnToAgreement} idTypes={idTypes} maxPeople={maxPeople} />;
}

function AddForm({ agreements, chosenAgreement, returnToAgreement, idTypes, maxPeople }) {
    const { t } = useTranslation();
    const form = useForm({ agreement: chosenAgreement, people: [emptyPerson()], return_to_agreement: returnToAgreement });
    const { data, setData, errors, processing } = form;
    const agreement = agreements.find((option) => option.value === data.agreement) ?? null;
    const left = agreement ? Math.max(0, agreement.people - agreement.placed) : 0;
    const filled = data.people.filter((person) => !isBlank(person));
    const room = Math.min(left, maxPeople);
    const title = t('leasing.occupants.form.addTitle');
    const backHref = agreement && returnToAgreement ? route(agreement.kind === 'contract' ? 'contracts.show' : 'rentals.show', agreement.value.split(':')[1]) : route('occupants.index');

    const chooseAgreement = (value) => {
        const next = agreements.find((option) => option.value === value);
        const space = next ? Math.max(1, next.people - next.placed) : 1;

        setData((current) => ({ ...current, agreement: value, people: current.people.slice(0, space) }));
    };

    const addRows = (count) => setData('people', [...data.people, ...Array.from({ length: Math.min(count, room - data.people.length) }, emptyPerson)]);

    const submit = () => {
        const people = data.people.filter((person) => !isBlank(person));

        // Empty rows are dropped before sending, so the errors that come back line up with the rows left.
        setData('people', people.length > 0 ? people : [emptyPerson()]);
        form.transform((sent) => ({ ...sent, people }));
        form.post(route('occupants.store'));
    };

    return (
        <DashboardLayout>
            <Head title={title} />

            <FormShell
                breadcrumbs={[{ label: t('leasing.occupants.title'), href: route('occupants.index') }, { label: title }]}
                title={title}
                description={t('leasing.occupants.form.description')}
                cancelHref={backHref}
                submitLabel={t('leasing.occupants.form.save', { count: Math.max(1, filled.length) })}
                processing={processing}
                onSubmit={submit}
            >
                <FormSection title={t('leasing.occupants.form.agreement.title')} icon={FileSignatureIcon} description={t('leasing.occupants.form.agreement.description')}>
                    <FieldGroup>
                        <Field data-invalid={errors.agreement ? true : undefined}>
                            <FieldLabel htmlFor="agreement">{t('leasing.occupants.picker.field')}</FieldLabel>
                            <AgreementPicker agreements={agreements} value={data.agreement} onChange={chooseAgreement} invalid={Boolean(errors.agreement)} />
                            {!errors.agreement && <FieldDescription>{t('leasing.occupants.picker.hint')}</FieldDescription>}
                            <FieldError>{errors.agreement}</FieldError>
                        </Field>
                        {agreement && <AgreementSummary agreement={agreement} adding={filled.length} />}
                    </FieldGroup>
                </FormSection>

                <FormSection title={t('leasing.occupants.form.people.title')} icon={UsersIcon} description={t('leasing.occupants.form.people.description')}>
                    {agreement === null ? (
                        <Alert>
                            <InfoIcon />
                            <AlertDescription>{t('leasing.occupants.form.people.chooseFirst')}</AlertDescription>
                        </Alert>
                    ) : left === 0 ? (
                        <Alert variant="destructive">
                            <TriangleAlertIcon />
                            <AlertDescription>{t('leasing.occupants.form.people.full')}</AlertDescription>
                        </Alert>
                    ) : (
                        <div className="flex flex-col gap-3">
                            {errors.people && (
                                <Alert variant="destructive">
                                    <TriangleAlertIcon />
                                    <AlertDescription>{errors.people}</AlertDescription>
                                </Alert>
                            )}
                            <ol className="flex flex-col gap-3">
                                {data.people.map((person, index) => (
                                    <PersonRow
                                        key={index}
                                        index={index}
                                        person={person}
                                        idTypes={idTypes}
                                        errors={errors}
                                        canRemove={data.people.length > 1}
                                        onChange={(changed) => setData('people', data.people.map((row, rowIndex) => (rowIndex === index ? changed : row)))}
                                        onRemove={() => setData('people', data.people.filter((_, rowIndex) => rowIndex !== index))}
                                    />
                                ))}
                            </ol>
                            <div className="flex flex-wrap items-center gap-2">
                                <Button type="button" variant="outline" onClick={() => addRows(1)} disabled={data.people.length >= room}>
                                    <PlusIcon data-icon="inline-start" />
                                    {t('leasing.occupants.form.people.add')}
                                </Button>
                                {room - data.people.length >= 5 && (
                                    <Button type="button" variant="ghost" onClick={() => addRows(5)}>
                                        {t('leasing.occupants.form.people.addFive')}
                                    </Button>
                                )}
                                {data.people.length >= room && <span className="text-sm text-muted-foreground">{t('leasing.occupants.form.people.tooMany', { left: room })}</span>}
                            </div>
                        </div>
                    )}
                </FormSection>
            </FormShell>
        </DashboardLayout>
    );
}

function EditForm({ occupant, agreements, idTypes }) {
    const { t } = useTranslation();
    const form = useForm({
        agreement: occupant.agreement,
        full_name: occupant.full_name ?? '',
        phone: occupant.phone ?? '',
        id_type: occupant.id_type ?? 'passport',
        id_number: occupant.id_number ?? '',
        nationality: occupant.nationality ?? '',
        employee_number: occupant.employee_number ?? '',
        notes: occupant.notes ?? '',
    });
    const { data, setData, errors, processing } = form;
    const agreement = agreements.find((option) => option.value === data.agreement) ?? null;
    const title = t('leasing.occupants.form.editTitle');
    const bind = (field) => ({ id: field, value: data[field], onChange: (value) => setData(field, value), error: errors[field] });

    return (
        <DashboardLayout>
            <Head title={title} />

            <FormShell
                breadcrumbs={[{ label: t('leasing.occupants.title'), href: route('occupants.index') }, { label: occupant.name }]}
                title={title}
                description={t('leasing.occupants.form.editDescription')}
                cancelHref={route('occupants.index')}
                submitLabel={t('leasing.occupants.form.saveChanges')}
                processing={processing}
                onSubmit={() => {
                    form.transform((sent) => ({ ...sent, agreement: sent.agreement ?? '' }));
                    form.put(route('occupants.update', occupant.id));
                }}
            >
                <FormSection title={t('leasing.occupants.form.details.title')} icon={IdCardIcon} description={t('leasing.occupants.form.details.description')}>
                    <FieldGroup className="grid gap-4 sm:grid-cols-2">
                        <TextField {...bind('full_name')} label={t('leasing.occupants.form.fields.fullName')} dir="auto" className="sm:col-span-2" />
                        <SelectField
                            {...bind('id_type')}
                            label={t('leasing.occupants.form.fields.idType')}
                            items={idTypes.map((type) => ({ value: type, label: t(`leasing.idTypes.${type}`) }))}
                        />
                        <TextField {...bind('id_number')} label={t('leasing.occupants.form.fields.idNumber')} inputClassName="font-mono" optional />
                        <TextField {...bind('nationality')} label={t('leasing.occupants.form.fields.nationality')} dir="auto" optional />
                        <TextField {...bind('phone')} label={t('leasing.occupants.form.fields.phone')} type="tel" inputMode="tel" optional />
                        <TextField {...bind('employee_number')} label={t('leasing.occupants.form.fields.employeeNumber')} inputClassName="font-mono" optional />
                    </FieldGroup>
                </FormSection>

                <FormSection title={t('leasing.occupants.form.agreement.title')} icon={FileSignatureIcon} description={t('leasing.occupants.form.agreement.editDescription')}>
                    <FieldGroup>
                        <Field data-invalid={errors.agreement ? true : undefined}>
                            <FieldLabel htmlFor="agreement">{t('leasing.occupants.picker.field')}</FieldLabel>
                            <AgreementPicker
                                agreements={agreements}
                                value={data.agreement}
                                onChange={(value) => setData('agreement', value)}
                                current={occupant.agreement}
                                allowNone
                                invalid={Boolean(errors.agreement)}
                            />
                            {!errors.agreement && <FieldDescription>{t('leasing.occupants.picker.hint')}</FieldDescription>}
                            <FieldError>{errors.agreement}</FieldError>
                        </Field>
                        {agreement && <AgreementSummary agreement={agreement} adding={agreement.value === occupant.agreement ? 0 : 1} />}
                    </FieldGroup>
                </FormSection>

                <FormSection title={t('leasing.common.notes')} icon={NotebookPenIcon} description={t('leasing.common.notesDescription')}>
                    <TextareaField {...bind('notes')} label={t('leasing.common.notes')} rows={3} />
                </FormSection>
            </FormShell>
        </DashboardLayout>
    );
}
