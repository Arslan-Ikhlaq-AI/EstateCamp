import { INCOME_TYPE_ICONS, PropertyIncomeStatusBadge } from '@/Components/FinanceBadges';
import { ChoiceField, FormSection, MoneyField, SelectField, TextareaField, TextField } from '@/Components/FormFields';
import FormShell from '@/Components/FormShell';
import { SingleVatFields } from '@/Components/VatFields';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { FieldGroup } from '@/components/ui/field';
import { todayIso } from '@/hooks/use-leasing-format';
import { useTranslation } from '@/hooks/use-translation';
import { singleVatValues } from '@/lib/vat';
import { Head, useForm } from '@inertiajs/react';
import { InvoiceInput } from '../Maintenance/Partials/CostFields';
import { BanknoteIcon, ReceiptIcon, TagIcon } from 'lucide-react';

const initialValues = (income, defaults, properties) => ({
    property_id: income?.property_id ?? defaults?.property_id ?? (properties.length === 1 ? properties[0].id : null),
    type: income?.type ?? null,
    title: income?.title ?? '',
    received_from: income?.received_from ?? '',
    amount: income?.amount ?? '',
    received_on: income?.received_on ?? todayIso(),
    method: income?.method ?? 'cash',
    reference: income?.reference ?? '',
    notes: income?.notes ?? '',
    ...singleVatValues(income?.vat),
    receipt: null,
    remove_receipt: false,
});

/**
 * Add money a property earned besides rent, such as parking or laundry,
 * or correct it: its type, what it was for, who paid, how much, when and
 * how, with the receipt. It is saved as received and counts in the
 * income and revenue. Opened from a property (or to correct one), the
 * property is chosen and cannot be changed. Saving goes back to the
 * property's payments.
 */
export default function Form({ income, defaults, properties, methods, types, currency }) {
    const { t } = useTranslation();
    const isEditing = income !== null;
    const form = useForm(initialValues(income, defaults, properties));
    const { data, setData, errors, processing } = form;
    const home = properties.find((option) => option.id === (income?.property_id ?? defaults?.property_id));
    const title = isEditing ? t('finance.propertyIncome.form.editTitle', { number: income.number }) : t('finance.propertyIncome.form.addTitle');

    const bind = (field) => ({ id: field, value: data[field], onChange: (value) => setData(field, value), error: errors[field] });

    const submit = () => {
        if (isEditing) {
            form.transform((values) => ({ ...values, _method: 'put' }));
            form.post(route('property-incomes.update', income.id), { forceFormData: true });
        } else {
            form.post(route('property-incomes.store'), { forceFormData: true });
        }
    };

    return (
        <DashboardLayout>
            <Head title={title} />

            <FormShell
                breadcrumbs={
                    home
                        ? [
                              { label: t('properties.title'), href: route('properties.index') },
                              { label: home.name, href: route('properties.show', home.id) },
                              { label: t('propertyPayments.title'), href: route('properties.payments', home.id) },
                              { label: isEditing ? income.number : title },
                          ]
                        : [{ label: t('properties.title'), href: route('properties.index') }, { label: title }]
                }
                title={title}
                description={t('finance.propertyIncome.form.description')}
                cancelHref={home ? route('properties.payments', home.id) : route('properties.index')}
                submitLabel={isEditing ? t('leasing.common.saveChanges') : t('finance.propertyIncome.form.save')}
                processing={processing}
                onSubmit={submit}
            >
                <FormSection title={t('finance.propertyIncome.form.what.title')} icon={TagIcon} description={t('finance.propertyIncome.form.what.description')}>
                    <FieldGroup className="grid gap-4 sm:grid-cols-2">
                        <SelectField
                            {...bind('property_id')}
                            label={t('finance.propertyIncome.form.fields.property')}
                            placeholder={t('finance.propertyIncome.form.fields.chooseProperty')}
                            items={properties.map((option) => ({ value: option.id, label: `${option.name} · ${option.code}` }))}
                            disabled={Boolean(home)}
                            description={home ? t('finance.propertyIncome.form.fields.propertyLocked') : undefined}
                            className="sm:col-span-2"
                        />
                        <ChoiceField
                            id="type"
                            label={t('finance.propertyIncome.form.fields.type')}
                            value={data.type}
                            onChange={(value) => setData('type', value)}
                            options={types.map((type) => ({ value: type, label: t(`finance.propertyIncome.types.${type}`), icon: INCOME_TYPE_ICONS[type] }))}
                            error={errors.type}
                            className="sm:col-span-2"
                        />
                        <TextField
                            {...bind('title')}
                            label={t('finance.propertyIncome.form.fields.title')}
                            placeholder={t('finance.propertyIncome.form.fields.titlePlaceholder')}
                            dir="auto"
                            className="sm:col-span-2"
                        />
                        <TextField
                            {...bind('received_from')}
                            label={t('finance.propertyIncome.form.fields.receivedFrom')}
                            placeholder={t('finance.propertyIncome.form.fields.receivedFromPlaceholder')}
                            dir="auto"
                            optional
                        />
                        <MoneyField {...bind('amount')} label={t('finance.propertyIncome.form.fields.amount')} currency={currency} />
                        <SingleVatFields data={data} setData={setData} errors={errors} amount={data.amount} currency={currency} className="sm:col-span-2" />
                    </FieldGroup>
                </FormSection>

                <FormSection title={t('finance.propertyIncome.form.payment.title')} icon={BanknoteIcon} description={t('finance.propertyIncome.form.payment.description')}>
                    <FieldGroup className="grid gap-4 sm:grid-cols-2">
                        {isEditing && (
                            <div className="flex h-9 items-center sm:col-span-2">
                                <PropertyIncomeStatusBadge status={income.status} />
                            </div>
                        )}
                        <TextField {...bind('received_on')} type="date" max={todayIso()} label={t('finance.propertyIncome.form.fields.receivedOn')} />
                        <SelectField
                            {...bind('method')}
                            label={t('finance.propertyIncome.form.fields.method')}
                            items={methods.map((method) => ({ value: method, label: t(`leasing.methods.${method}`) }))}
                        />
                        <TextField
                            {...bind('reference')}
                            label={t('finance.propertyIncome.form.fields.reference')}
                            placeholder={t('finance.propertyIncome.form.fields.referencePlaceholder')}
                            optional
                            className="sm:col-span-2"
                        />
                    </FieldGroup>
                </FormSection>

                <FormSection title={t('finance.propertyIncome.form.receipt.title')} icon={ReceiptIcon} description={t('finance.propertyIncome.form.receipt.description')}>
                    <FieldGroup className="grid gap-4">
                        <InvoiceInput
                            id="receipt"
                            label={t('finance.propertyIncome.form.fields.receipt')}
                            file={data.receipt}
                            url={income?.receipt_url}
                            name={income?.receipt_name}
                            removed={data.remove_receipt}
                            onFile={(file) => setData((current) => ({ ...current, receipt: file, remove_receipt: false }))}
                            onRemove={() => setData((current) => ({ ...current, receipt: null, remove_receipt: Boolean(income?.receipt_url) }))}
                            error={errors.receipt}
                            addText={t('finance.propertyIncome.form.fields.addReceipt')}
                            viewText={t('finance.propertyIncome.form.fields.viewReceipt')}
                        />
                        <TextareaField {...bind('notes')} label={t('leasing.common.notes')} optional rows={3} />
                    </FieldGroup>
                </FormSection>
            </FormShell>
        </DashboardLayout>
    );
}
