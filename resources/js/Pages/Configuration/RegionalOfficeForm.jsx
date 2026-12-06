import { FormSection, TextField } from '@/Components/FormFields';
import FormShell from '@/Components/FormShell';
import DashboardLayout from '@/Layouts/DashboardLayout';
import LocationFields from '@/Pages/Properties/Partials/LocationFields';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { useTranslation } from '@/hooks/use-translation';
import { Head, useForm } from '@inertiajs/react';
import { ArrowRightLeftIcon } from 'lucide-react';
import { useMemo } from 'react';
import PropertyMultiSelect from './Partials/PropertyMultiSelect';

/**
 * The add or edit page for a regional office: its name and contact
 * details, where it is, and the company's properties it looks after. A
 * property sits under one office, so ticking one under another office moves it.
 */
export default function RegionalOfficeForm({ office, defaultCountry, countries, places, properties }) {
    const { t } = useTranslation();
    const isEditing = Boolean(office);
    const { data, setData, errors, processing, post, put } = useForm({
        name: office?.name ?? '',
        code: office?.code ?? '',
        country_code: office?.country_code ?? defaultCountry ?? '',
        city: office?.city ?? '',
        address: office?.address ?? '',
        phone: office?.phone ?? '',
        email: office?.email ?? '',
        is_active: office?.is_active ?? true,
        property_ids: office?.property_ids ?? [],
    });
    const bind = (field) => ({ id: `office-${field}`, value: data[field], onChange: (value) => setData(field, value), error: errors[field] });
    const listTitle = t('staff.offices.title');
    const listHref = route('configuration.regional-offices');
    const title = isEditing ? t('staff.offices.editTitle', { name: office.name }) : t('staff.offices.add');

    // Each property's second line: its code and city, and the office it is under now if another one.
    const choices = useMemo(
        () =>
            properties.map((property) => ({
                id: property.id,
                name: property.name,
                code: [property.code, property.city, property.office && property.office.id !== office?.id && t('staff.offices.form.underOffice', { name: property.office.name })]
                    .filter(Boolean)
                    .join(' · '),
            })),
        [properties, office, t],
    );
    const moving = properties.filter((property) => data.property_ids.includes(property.id) && property.office && property.office.id !== office?.id).length;

    const submit = () => (isEditing ? put(route('configuration.regional-offices.update', office.id)) : post(route('configuration.regional-offices.store')));

    return (
        <DashboardLayout>
            <Head title={title} />

            <FormShell
                breadcrumbs={[{ label: t('nav.configuration') }, { label: listTitle, href: listHref }, { label: title }]}
                title={title}
                description={t('staff.offices.form.description')}
                cancelHref={listHref}
                submitLabel={isEditing ? t('staff.offices.save') : t('staff.offices.add')}
                processing={processing}
                onSubmit={submit}
            >
                <FormSection title={t('staff.offices.form.details')} description={t('staff.offices.form.detailsDescription')}>
                    <FieldGroup className="grid gap-4 sm:grid-cols-[1fr_9rem]">
                        <TextField {...bind('name')} label={t('staff.offices.fields.name')} placeholder={t('staff.offices.fields.namePlaceholder')} dir="auto" />
                        <TextField {...bind('code')} label={t('staff.offices.fields.code')} placeholder={t('staff.offices.fields.codePlaceholder')} optional inputClassName="uppercase" />
                        <TextField {...bind('phone')} type="tel" label={t('staff.offices.fields.phone')} optional autoComplete="tel" />
                        <span className="max-sm:hidden" />
                        <TextField {...bind('email')} type="email" label={t('staff.offices.fields.email')} optional autoComplete="email" className="sm:col-span-2" />
                        <Field orientation="horizontal" className="sm:col-span-2">
                            <Checkbox id="office-active" checked={data.is_active} onCheckedChange={(checked) => setData('is_active', Boolean(checked))} />
                            <div className="flex flex-col gap-0.5">
                                <FieldLabel htmlFor="office-active" className="font-normal">
                                    {t('staff.offices.fields.active')}
                                </FieldLabel>
                                <FieldDescription>{t('staff.offices.dialogDescription')}</FieldDescription>
                            </div>
                        </Field>
                    </FieldGroup>
                </FormSection>

                <FormSection title={t('staff.offices.form.location')} description={t('staff.offices.form.locationDescription')}>
                    <LocationFields data={data} setData={setData} errors={errors} countries={countries} places={places} />
                </FormSection>

                <FormSection title={t('staff.offices.form.properties')} description={t('staff.offices.form.propertiesDescription')}>
                    <div className="flex flex-col gap-4">
                        <PropertyMultiSelect
                            id="office-properties"
                            label={t('staff.offices.form.propertiesLabel')}
                            properties={choices}
                            value={data.property_ids}
                            error={errors.property_ids}
                            onChange={(ids) => setData('property_ids', ids)}
                        />
                        {moving > 0 && (
                            <Alert>
                                <ArrowRightLeftIcon />
                                <AlertDescription>{t('staff.offices.form.moving', { count: moving })}</AlertDescription>
                            </Alert>
                        )}
                    </div>
                </FormSection>
            </FormShell>
        </DashboardLayout>
    );
}
