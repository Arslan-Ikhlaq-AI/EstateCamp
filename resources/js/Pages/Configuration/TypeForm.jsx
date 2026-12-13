import { ChoiceField, FormSection, SelectField, TextareaField, TextField } from '@/Components/FormFields';
import FormShell from '@/Components/FormShell';
import { ChequeNamedStatusBadge } from '@/Components/LeasingBadges';
import { MaintenanceStatusBadge } from '@/Components/MaintenanceBadges';
import { LEVEL_ICONS } from '@/Components/StaffBadges';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, useForm } from '@inertiajs/react';
import { blankType, KINDS, typeValues } from './Partials/typeKinds';
import { FileTextIcon, ListIcon, ShieldCheckIcon, TagIcon } from 'lucide-react';

const STAGES = ['open', 'in_progress', 'completed', 'cancelled'];

// What a cheque status can mean: pending, approved, bounced or cancelled.
const CHEQUE_STAGES = ['pending', 'received', 'deposited', 'cleared', 'bounced', 'cancelled'];

const LEVELS = ['head_office', 'regional', 'site'];

const ACCESS_LEVELS = ['self', 'supervisor', 'admin'];

// A dot of each colour a maintenance or cheque status can take, for the colour choice.
const SWATCH_CLASSES = { cyan: 'bg-brand-cyan', navy: 'bg-primary', amber: 'bg-warning', green: 'bg-success', red: 'bg-destructive', grey: 'bg-muted-foreground/50' };
const SWATCHES = Object.fromEntries(
    Object.entries(SWATCH_CLASSES).map(([color, className]) => [color, () => <span aria-hidden="true" data-icon="inline-start" className={cn('size-3 rounded-full', className)} />]),
);

/**
 * The add or edit page for one entry of a configuration list (maintenance
 * status or category, cheque status, staff role): its name, what it means
 * where the list has more settings, and where it sits in the list.
 */
export default function TypeForm({ kind, type, nextOrder }) {
    const { t } = useTranslation();
    const config = KINDS[kind];
    const isEditing = Boolean(type);
    const { data, setData, errors, processing, post, put } = useForm(isEditing ? typeValues(kind, type) : blankType(kind, nextOrder));
    const listTitle = t(`configuration.types.${kind}.title`);
    const title = t(isEditing ? `configuration.types.${kind}.editTitle` : `configuration.types.${kind}.addTitle`);
    const listHref = route(config.route);
    const isStatus = kind === 'maintenanceStatus' || kind === 'chequeStatus';
    const StatusBadge = kind === 'chequeStatus' ? ChequeNamedStatusBadge : MaintenanceStatusBadge;
    const stages = kind === 'chequeStatus' ? CHEQUE_STAGES : STAGES;

    const submit = () => (isEditing ? put(route(`${config.route}.update`, type.id)) : post(route(`${config.route}.store`)));

    return (
        <DashboardLayout>
            <Head title={title} />

            <FormShell
                breadcrumbs={[{ label: t('nav.configuration') }, { label: listTitle, href: listHref }, { label: title }]}
                title={title}
                description={t(`configuration.types.${kind}.description`)}
                cancelHref={listHref}
                submitLabel={isEditing ? t('configuration.types.save') : title}
                processing={processing}
                onSubmit={submit}
            >
                <FormSection title={t('configuration.types.sections.details')} icon={FileTextIcon} description={t('configuration.types.sections.detailsDescription')}>
                    <FieldGroup className="gap-4">
                        <TextField id="type-name" label={t('configuration.types.fields.name')} value={data.name} onChange={(value) => setData('name', value)} error={errors.name} dir="auto" />
                        <TextareaField
                            id="type-description"
                            label={t('configuration.types.fields.description')}
                            value={data.description}
                            onChange={(value) => setData('description', value)}
                            error={errors.description}
                            rows={3}
                            optional
                        />
                    </FieldGroup>
                </FormSection>

                {isStatus && (
                    <FormSection
                        title={t('configuration.types.sections.meaning')} icon={TagIcon}
                        description={t('configuration.types.sections.meaningDescription')}
                        action={<StatusBadge status={{ ...data, name: data.name || t('configuration.types.fields.name') }} />}
                    >
                        <FieldGroup className="gap-4">
                            <SelectField
                                id="type-stage"
                                label={t('configuration.types.fields.stage')}
                                value={data.stage}
                                onChange={(value) => setData('stage', value)}
                                items={stages.map((stage) => ({ value: stage, label: t(`configuration.types.${kind === 'chequeStatus' ? 'chequeStages' : 'stages'}.${stage}`) }))}
                                description={t(kind === 'chequeStatus' ? 'configuration.types.fields.chequeStageHint' : 'configuration.types.fields.stageHint')}
                                error={errors.stage}
                            />
                            <ChoiceField
                                id="type-color"
                                label={t('configuration.types.fields.color')}
                                value={data.color}
                                onChange={(value) => setData('color', value)}
                                options={Object.keys(SWATCHES).map((color) => ({ value: color, label: t(`configuration.types.colors.${color}`), icon: SWATCHES[color] }))}
                                error={errors.color}
                            />
                        </FieldGroup>
                    </FormSection>
                )}

                {kind === 'staffRole' && (
                    <FormSection title={t('configuration.types.sections.access')} icon={ShieldCheckIcon} description={t('configuration.types.sections.accessDescription')}>
                        <FieldGroup className="gap-4">
                            <ChoiceField
                                id="type-level"
                                label={t('configuration.types.fields.level')}
                                value={data.level}
                                onChange={(value) => setData('level', value)}
                                options={LEVELS.map((level) => ({ value: level, label: t(`staff.levels.${level}`), icon: LEVEL_ICONS[level] }))}
                                description={t('configuration.types.fields.levelHint')}
                                error={errors.level}
                            />
                            <SelectField
                                id="type-staff-access"
                                label={t('configuration.types.fields.staffAccess')}
                                value={data.staff_access}
                                onChange={(value) => setData('staff_access', value)}
                                items={ACCESS_LEVELS.map((level) => ({ value: level, label: t(`staff.access.levels.${level}`) }))}
                                description={`${t(`staff.access.descriptions.${data.staff_access}`)} ${t('configuration.types.fields.staffAccessHint')}`}
                                error={errors.staff_access}
                            />
                            <Field orientation="horizontal">
                                <Checkbox id="type-app-access" checked={data.app_access} onCheckedChange={(checked) => setData('app_access', Boolean(checked))} />
                                <FieldLabel htmlFor="type-app-access" className="font-normal">
                                    {t('staff.access.app')}
                                </FieldLabel>
                            </Field>
                        </FieldGroup>
                    </FormSection>
                )}

                <FormSection title={t('configuration.types.sections.listing')} icon={ListIcon} description={t('configuration.types.sections.listingDescription')}>
                    <FieldGroup className="grid gap-4 sm:grid-cols-[10rem_1fr] sm:items-start">
                        <TextField
                            id="type-order"
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={999}
                            label={t('configuration.types.fields.order')}
                            value={data.sort_order}
                            onChange={(value) => setData('sort_order', value)}
                            error={errors.sort_order}
                        />
                        <Field orientation="horizontal" className="sm:pt-7">
                            <Checkbox id="type-active" checked={data.is_active} onCheckedChange={(checked) => setData('is_active', Boolean(checked))} />
                            <div className="flex flex-col gap-0.5">
                                <FieldLabel htmlFor="type-active" className="font-normal">
                                    {t('configuration.types.fields.active')}
                                </FieldLabel>
                                <FieldDescription>{t('configuration.types.dialogDescription')}</FieldDescription>
                            </div>
                        </Field>
                    </FieldGroup>
                </FormSection>
            </FormShell>
        </DashboardLayout>
    );
}
