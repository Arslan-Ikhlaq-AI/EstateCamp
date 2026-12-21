import { SectionCard } from '@/Components/DetailCards';
import { FormSection, PasswordField, TextField } from '@/Components/FormFields';
import FormShell from '@/Components/FormShell';
import PlanAllowance from '@/Components/PlanAllowance';
import { StaffAvatar } from '@/Components/StaffBadges';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { FieldGroup } from '@/components/ui/field';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, useForm } from '@inertiajs/react';
import { Building2Icon, ChevronDownIcon, ContactRoundIcon, InfoIcon, MailIcon, PowerIcon, RotateCcwIcon, ShieldCheckIcon, SlidersHorizontalIcon, UserRoundIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ModuleCard, setModulePermissions, togglePermission, usePermissionPages } from './Partials/PermissionMatrix';
import PropertyMultiSelect from './Partials/PropertyMultiSelect';
import RolePicker from './Partials/RolePicker';
import { roleIcon } from './Partials/UserAccess';

/**
 * What a role ticks for a new user: its own permissions, and the staff
 * pages its staff record opens. Everyone but a super admin joins the staff.
 */
const roleDefaults = (role) => (role ? [...new Set([...role.permissions, ...(role.value === 'super_admin' ? [] : role.staffPages)])] : []);

/**
 * Who is being added, their role and how much of the app it gives, their
 * properties and how their account starts, kept up to date while the form
 * is filled in.
 */
function Summary({ data, role, properties, onCount, total, isCustom }) {
    const { t, tOr, formatNumber } = useTranslation();
    const isFull = role?.value === 'super_admin';
    const share = total > 0 ? Math.min(100, (onCount / total) * 100) : 0;
    const name = `${data.first_name} ${data.last_name}`.trim();
    const chosenProperties = properties.filter((property) => data.property_ids.includes(property.id));
    const Icon = roleIcon(role?.value);
    const facts = [
        { icon: PowerIcon, label: t('permissions.account.summaryActive'), isOn: true },
        { icon: ContactRoundIcon, label: t(isFull ? 'permissions.account.summaryNotStaff' : 'permissions.account.summaryStaff'), isOn: !isFull },
        { icon: MailIcon, label: t('permissions.account.summaryEmail'), isOn: true },
    ];

    return (
        <SectionCard title={t('permissions.addUser.summary.title')}>
            <div className="flex flex-col gap-5">
                <div className="flex min-w-0 items-center gap-3">
                    <StaffAvatar name={name || '?'} className="size-12" />
                    <div className="flex min-w-0 flex-col gap-0.5">
                        <span dir="auto" className="truncate text-base font-semibold">
                            {name || '—'}
                        </span>
                        <span className="truncate text-[0.8125rem] text-muted-foreground">{data.email.trim() || t('permissions.addUser.summary.noEmail')}</span>
                    </div>
                </div>

                {role && (
                    <div className="flex flex-col gap-3 rounded-xl bg-brand-cyan/[0.06] p-4 ring-1 ring-brand-cyan/15">
                        <div className="flex flex-wrap items-center gap-2">
                            <Badge variant={isFull ? 'warning' : 'info'}>
                                <Icon data-icon="inline-start" />
                                {tOr(`permissions.roles.${role.value}.name`, role.name)}
                            </Badge>
                            {isCustom && !isFull && (
                                <Badge variant="outline">
                                    <SlidersHorizontalIcon data-icon="inline-start" />
                                    {t('permissions.users.custom')}
                                </Badge>
                            )}
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <span className="flex items-baseline justify-between gap-2 text-xs">
                                <span className="font-medium">{t('permissions.user.matrix')}</span>
                                <span className="font-semibold tabular-nums">
                                    {isFull ? t('permissions.users.everything') : t('permissions.users.count', { count: formatNumber(onCount), total: formatNumber(total) })}
                                </span>
                            </span>
                            <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-muted">
                                <span
                                    className={cn(
                                        'block h-full rounded-full bg-linear-to-r from-brand-cyan to-brand-navy transition-[width] duration-300 rtl:bg-linear-to-l',
                                        isFull && 'from-brand-sun to-gold',
                                    )}
                                    style={{ width: `${isFull ? 100 : share}%` }}
                                />
                            </span>
                        </div>
                        {role.camps && (
                            <div className="flex flex-col gap-1.5 border-t border-brand-cyan/15 pt-3">
                                <span className="text-xs font-medium">{t('permissions.addUser.properties')}</span>
                                {chosenProperties.length === 0 ? (
                                    <span className="text-xs text-destructive">{t('permissions.addUser.summary.noProperties')}</span>
                                ) : (
                                    <span className="flex flex-wrap gap-1.5">
                                        {chosenProperties.map((property) => (
                                            <Badge key={property.id} variant="outline">
                                                <Building2Icon data-icon="inline-start" />
                                                <span dir="auto">{property.name}</span>
                                            </Badge>
                                        ))}
                                    </span>
                                )}
                            </div>
                        )}
                    </div>
                )}

                <ul className="flex flex-col gap-2.5 text-[0.8125rem]">
                    {facts.map((fact) => (
                        <li key={fact.label} className="flex items-center gap-2.5">
                            <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-lg', fact.isOn ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground')}>
                                <fact.icon className="size-3.5" />
                            </span>
                            {fact.label}
                        </li>
                    ))}
                </ul>

                <p className="flex gap-2 border-t pt-4 text-[0.8125rem] text-pretty text-muted-foreground">
                    <InfoIcon className="mt-0.5 size-4 shrink-0" />
                    {t('permissions.addUser.summary.next')}
                </p>
            </div>
        </SectionCard>
    );
}

/**
 * Add a user to the company: their first and last name, the email and
 * password they sign in with, a role from those the signed-in user may give
 * (each card saying how many permissions it brings), the properties of an
 * area manager or camp boss, and the role's permissions in a folded box to
 * open when any should change. Every new user starts active, and everyone
 * but a super admin joins the staff.
 */
export default function AddUser({ roles, properties, modules, givable, companyWide, userAllowance }) {
    const { t, tOr, formatNumber } = useTranslation();
    const givableRoles = roles.filter((role) => role.givable);
    const firstRole = givableRoles.find((role) => role.value !== 'super_admin') ?? givableRoles[0];
    const form = useForm({ first_name: '', last_name: '', email: '', password: '', role: firstRole?.value ?? null, property_ids: [], permissions: roleDefaults(firstRole) });
    const { data, setData, errors, processing } = form;
    // Whether the ticks were changed by hand, so they no longer follow the role.
    const [isCustom, setIsCustom] = useState(false);
    const [isOpen, setIsOpen] = useState(false);

    const bind = (field) => ({ id: `user-${field}`, value: data[field], onChange: (value) => setData(field, value), error: errors[field] });
    const chosen = roles.find((role) => role.value === data.role);
    const isFull = chosen?.value === 'super_admin';
    const roleName = chosen ? tOr(`permissions.roles.${chosen.value}.name`, chosen.name) : '';
    const listHref = route('configuration.users');
    const title = t('permissions.users.add');

    const { shownModules, allKeys, enabledKeys } = usePermissionPages(modules, companyWide, Boolean(chosen?.camps));
    const givableSet = useMemo(() => new Set(givable), [givable]);
    const shown = useMemo(() => new Set(isFull ? allKeys : data.permissions), [isFull, allKeys, data.permissions]);
    const mayChange = (page, key) => !isFull && page.enabled && givableSet.has(key);
    const onCount = isFull ? enabledKeys.length : enabledKeys.filter((key) => shown.has(key)).length;
    const counts = { role: roleName, count: formatNumber(onCount), total: formatNumber(enabledKeys.length) };

    // A new role brings its own ticks, and properties only for the roles limited to some.
    const chooseRole = (value) => {
        const role = roles.find((option) => option.value === value);

        setIsCustom(false);
        setData((current) => ({ ...current, role: value, permissions: roleDefaults(role), property_ids: role?.camps ? current.property_ids : [] }));
    };

    const changePermissions = (permissions) => {
        setIsCustom(true);
        setData('permissions', permissions);
    };

    const resetPermissions = () => {
        setIsCustom(false);
        setData('permissions', roleDefaults(chosen));
    };

    const submit = () => {
        form.transform((values) => ({
            ...values,
            property_ids: chosen?.camps ? values.property_ids : [],
            // Left as the role ticked them, they keep following the role.
            permissions: isCustom && !isFull ? values.permissions : null,
        }));
        form.post(route('configuration.users.store'));
    };

    return (
        <DashboardLayout>
            <Head title={title} />

            <FormShell
                breadcrumbs={[{ label: t('nav.configuration') }, { label: t('permissions.users.title'), href: listHref }, { label: title }]}
                title={title}
                description={t('permissions.users.addDescription')}
                cancelHref={listHref}
                submitLabel={title}
                processing={processing}
                onSubmit={submit}
                aside={<Summary data={data} role={chosen} properties={properties} onCount={onCount} total={enabledKeys.length} isCustom={isCustom} />}
            >
                <PlanAllowance kind="users" allowance={userAllowance} />

                <FormSection title={t('permissions.addUser.details.title')} icon={UserRoundIcon} description={t('permissions.addUser.details.description')}>
                    <FieldGroup className="grid gap-4 sm:grid-cols-2">
                        <TextField {...bind('first_name')} label={t('permissions.users.fields.firstName')} autoComplete="off" dir="auto" />
                        <TextField {...bind('last_name')} label={t('permissions.users.fields.lastName')} autoComplete="off" dir="auto" />
                        <TextField {...bind('email')} type="email" label={t('permissions.users.fields.email')} autoComplete="off" />
                        <PasswordField {...bind('password')} label={t('permissions.users.fields.password')} description={t('permissions.users.fields.passwordHint')} />
                    </FieldGroup>
                </FormSection>

                <FormSection title={t('permissions.user.roleSection')} icon={ShieldCheckIcon} description={t('permissions.addUser.roleDescription')}>
                    <RolePicker roles={roles} value={data.role} error={errors.role} onChange={chooseRole} className="grid sm:grid-cols-2" />
                </FormSection>

                {chosen?.camps && (
                    <FormSection
                        title={t('permissions.addUser.properties')} icon={Building2Icon}
                        description={t(chosen.value === 'camp_boss' ? 'permissions.addUser.propertiesCampBoss' : 'permissions.addUser.propertiesAreaManager')}
                    >
                        <PropertyMultiSelect
                            id="user-properties"
                            label={t('permissions.addUser.propertiesLabel')}
                            properties={properties}
                            value={data.property_ids}
                            error={errors.property_ids ?? errors['property_ids.0']}
                            onChange={(ids) => setData('property_ids', ids)}
                        />
                    </FormSection>
                )}

                {chosen && (
                    <Card className="gap-0 overflow-hidden py-0">
                        <Collapsible open={isOpen} onOpenChange={setIsOpen}>
                            <div className="flex flex-col gap-4 p-4 sm:p-5 lg:px-6">
                                <div className="flex items-start gap-3.5">
                                    <span
                                        className={cn(
                                            'flex size-10 shrink-0 items-center justify-center rounded-xl bg-linear-to-br text-white shadow-md inset-ring inset-ring-white/25',
                                            isFull ? 'from-brand-sun to-gold text-brand-navy' : 'from-brand-cyan to-brand-navy',
                                        )}
                                    >
                                        <SlidersHorizontalIcon className="size-5" />
                                    </span>
                                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                                        <span className="flex flex-wrap items-center gap-2 font-heading text-base font-semibold">
                                            {t('permissions.user.matrix')}
                                            {!isFull && <Badge variant={isCustom ? 'outline' : 'info'}>{t(isCustom ? 'permissions.users.custom' : 'permissions.users.fromRole')}</Badge>}
                                        </span>
                                        <span className="text-sm text-pretty text-muted-foreground">
                                            {isFull ? t('permissions.addUser.matrixSuperAdmin') : t(isCustom ? 'permissions.addUser.permissionsChanged' : 'permissions.addUser.permissionsFrom', counts)}
                                        </span>
                                    </div>
                                </div>

                                {!isFull && (
                                    <div className="flex flex-col gap-3 rounded-xl bg-brand-cyan/[0.06] px-4 py-3 ring-1 ring-brand-cyan/20 sm:flex-row sm:items-center">
                                        <span className="flex min-w-0 flex-1 items-start gap-2.5 text-[0.8125rem] text-pretty">
                                            <InfoIcon className="mt-0.5 size-4 shrink-0 text-brand-ink" />
                                            {t('permissions.addUser.permissionsHint')}
                                        </span>
                                        <span className="flex shrink-0 flex-wrap gap-2">
                                            {isCustom && (
                                                <Button type="button" variant="ghost" size="sm" onClick={resetPermissions}>
                                                    <RotateCcwIcon data-icon="inline-start" />
                                                    {t('permissions.addUser.resetToRole')}
                                                </Button>
                                            )}
                                            <CollapsibleTrigger render={<Button type="button" variant="outline" size="sm" />}>
                                                {t(isOpen ? 'permissions.addUser.hidePermissions' : 'permissions.addUser.showPermissions')}
                                                <ChevronDownIcon data-icon="inline-end" className={cn('transition-transform', isOpen && 'rotate-180')} />
                                            </CollapsibleTrigger>
                                        </span>
                                    </div>
                                )}
                            </div>

                            <CollapsibleContent>
                                {errors.permissions && <p className="px-4 pb-3 text-sm text-destructive sm:px-5 lg:px-6">{errors.permissions}</p>}
                                {shownModules.map((module) => (
                                    <ModuleCard
                                        key={module.key}
                                        flat
                                        module={module}
                                        shown={shown}
                                        isEditable={!isFull}
                                        mayChange={mayChange}
                                        onToggle={(page, action, checked) => changePermissions(togglePermission(data.permissions, allKeys, mayChange, page, action, checked))}
                                        onModule={(module, on) => changePermissions(setModulePermissions(data.permissions, allKeys, mayChange, module, on))}
                                    />
                                ))}
                            </CollapsibleContent>
                        </Collapsible>
                    </Card>
                )}
            </FormShell>
        </DashboardLayout>
    );
}
