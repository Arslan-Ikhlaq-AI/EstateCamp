import FlashMessages from '@/Components/FlashMessages';
import { FormSection, PasswordField, TextField } from '@/Components/FormFields';
import { FormActions } from '@/Components/FormShell';
import PageHeader from '@/Components/PageHeader';
import { StaffAvatar } from '@/Components/StaffBadges';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { FieldGroup } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, Link, useForm } from '@inertiajs/react';
import { Building2Icon, CalendarIcon, ChevronDownIcon, ExternalLinkIcon, InfoIcon, PowerOffIcon, RotateCcwIcon, ShieldCheckIcon, SlidersHorizontalIcon, UserRoundIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ModuleCard, setModulePermissions, togglePermission, usePermissionPages } from './Partials/PermissionMatrix';
import PropertyMultiSelect from './Partials/PropertyMultiSelect';
import RolePicker from './Partials/RolePicker';
import { FULL_ACCESS, roleIcon, useAccessName } from './Partials/UserAccess';
import { ActiveCheckbox, StaffCheckbox } from './Partials/UserStatus';

/**
 * The user at a glance, kept up to date while the page is changed: who
 * they are, their role and how much of the app it gives, and their
 * properties.
 */
function Profile({ user, name, email, roleSlug, roleName, isFull, isCustom, onCount, total, properties }) {
    const { t, formatNumber, formatDate } = useTranslation();
    const accessName = useAccessName();
    const share = total > 0 ? Math.min(100, (onCount / total) * 100) : 0;
    const Icon = roleIcon(isFull ? 'super_admin' : roleSlug);

    return (
        <Card className="gap-0 overflow-hidden pt-0">
            <div aria-hidden="true" className="h-20 bg-linear-to-br from-brand-navy via-brand-navy to-brand-cyan rtl:bg-linear-to-bl" />
            <CardContent className="-mt-9 flex flex-col gap-5">
                <div className="flex flex-col gap-3">
                    <StaffAvatar name={name || user.name} className={cn('size-16 text-lg ring-4 ring-card', !user.isActive && 'grayscale')} />
                    <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="flex min-w-0 flex-wrap items-center gap-2">
                            <span dir="auto" className="truncate font-heading text-lg font-semibold">
                                {name || user.name}
                            </span>
                            {user.isYou && <Badge variant="info">{t('permissions.users.you')}</Badge>}
                            {!user.isActive && (
                                <Badge variant="destructive">
                                    <PowerOffIcon data-icon="inline-start" />
                                    {t('permissions.account.inactive')}
                                </Badge>
                            )}
                        </span>
                        <span className="truncate text-[0.8125rem] text-muted-foreground">{email || user.email}</span>
                    </div>
                </div>

                <div className="flex flex-col gap-3 rounded-xl bg-brand-cyan/[0.06] p-4 ring-1 ring-brand-cyan/15">
                    <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={isFull ? 'warning' : 'info'}>
                            <Icon data-icon="inline-start" />
                            {roleName ?? accessName(user)}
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
                    {properties && (
                        <div className="flex flex-col gap-1.5 border-t border-brand-cyan/15 pt-3">
                            <span className="text-xs font-medium">{t('permissions.addUser.properties')}</span>
                            {properties.length === 0 ? (
                                <span className="text-xs text-destructive">{t('permissions.addUser.summary.noProperties')}</span>
                            ) : (
                                <span className="flex flex-wrap gap-1.5">
                                    {properties.map((property) => (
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

                {user.addedOn && (
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                        <CalendarIcon className="size-3.5" />
                        {t('permissions.user.addedOn', { date: formatDate(user.addedOn) })}
                    </span>
                )}
            </CardContent>
        </Card>
    );
}

/**
 * Whether the user may sign in and whether they are on the staff, each
 * saved as soon as it is ticked (asking first before unticking), and for a
 * staff member the access their staff record gives.
 */
function Status({ user }) {
    const { t } = useTranslation();
    const can = useCan();
    const staff = user.staff;

    return (
        <Card>
            <CardHeader className="border-b">
                <CardTitle>{t('permissions.user.status.title')}</CardTitle>
                <CardDescription>{t('permissions.user.status.description')}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
                <div className="grid gap-3 sm:grid-cols-2">
                    <ActiveCheckbox user={user} withDescription className="rounded-xl p-3 ring-1 ring-foreground/10" />
                    <StaffCheckbox user={user} withDescription className="rounded-xl p-3 ring-1 ring-foreground/10" />
                </div>

                {staff && (
                    <div className="flex flex-col gap-3 border-t pt-4">
                        <div className="grid grid-cols-2 gap-2">
                            <div className="flex flex-col gap-0.5 rounded-xl bg-muted/50 p-3 ring-1 ring-foreground/[0.06]">
                                <span className="text-xs text-muted-foreground">{t('permissions.user.staffLevel')}</span>
                                <span className="text-sm font-semibold">{t(`staff.access.levels.${staff.access}`)}</span>
                            </div>
                            <div className="flex flex-col gap-0.5 rounded-xl bg-muted/50 p-3 ring-1 ring-foreground/[0.06]">
                                <span className="text-xs text-muted-foreground">{t('permissions.user.staffApp')}</span>
                                <span className="text-sm font-semibold">{t(staff.appAccess ? 'permissions.user.staffAppYes' : 'permissions.user.staffAppNo')}</span>
                            </div>
                        </div>
                        <p className="text-xs text-pretty text-muted-foreground">{t('permissions.user.staffReset')}</p>
                        {can('staff.view') && !staff.isRemoved && (
                            <Button variant="outline" size="sm" className="self-start" render={<Link href={route('staff.show', staff.id)} />} nativeButton={false}>
                                <ExternalLinkIcon data-icon="inline-start" />
                                {t('permissions.user.editStaff')}
                            </Button>
                        )}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}

/**
 * One user's page: their name and email and a new password, their role
 * (each card saying how many permissions it brings; a staff sign-in may go
 * without one), the properties of an area manager or camp boss, and every
 * permission page by page under each menu, to tick or untick, with
 * whether they may sign in and are on the staff, saved at once. Beside
 * them, the user at a glance.
 * Ticking an action on a page ticks seeing it too, and unticking seeing it
 * unticks the rest.
 */
export default function UserPermissions({ user, modules, roles, givable, companyWide, properties }) {
    const { t, tOr, formatNumber } = useTranslation();
    const isStaff = user.staff !== null;
    const form = useForm({
        first_name: user.firstName,
        last_name: user.lastName,
        email: user.email,
        role: user.role?.slug ?? null,
        property_ids: user.propertyIds,
        custom: user.custom,
        permissions: user.permissions,
        password: '',
    });
    const { data, setData, errors, processing, isDirty } = form;
    const [isOpen, setIsOpen] = useState(true);

    const role = roles.find((option) => option.value === data.role);
    const isCampRole = Boolean(role?.camps);

    // Pages the company has switched off, and for a camp role those about the whole company, cannot be given.
    const { shownModules, allKeys, enabledKeys } = usePermissionPages(modules, companyWide, isCampRole);
    const givableSet = useMemo(() => new Set(givable), [givable]);

    // A super admin made something else here is narrowed from then on.
    const isFull = user.kind === 'platform_admin' || data.role === 'super_admin';
    const defaults = data.role === (user.role?.slug ?? null) ? user.defaults : role ? [...new Set([...role.permissions, ...(isCampRole ? [] : user.staffPages)])] : user.staffDefaults;
    const shown = useMemo(() => new Set(isFull ? allKeys : data.custom ? data.permissions : defaults), [isFull, allKeys, data.custom, data.permissions, defaults]);
    const isEditable = user.canEdit && !isFull;
    const mayChange = (page, key) => isEditable && page.enabled && givableSet.has(key);
    const onCount = isFull ? enabledKeys.length : enabledKeys.filter((key) => shown.has(key)).length;

    const roleName = role ? tOr(`permissions.roles.${role.value}.name`, role.name) : user.kind === 'platform_admin' ? null : t('permissions.user.noRole');
    const counts = { role: roleName ?? '', count: formatNumber(onCount), total: formatNumber(enabledKeys.length) };
    const chosenProperties = isCampRole ? properties.filter((property) => data.property_ids.includes(property.id)) : null;
    const name = `${data.first_name} ${data.last_name}`.trim();
    const listHref = route('configuration.users');

    // Ticking or unticking anything chooses for them, starting from what the role gives.
    const changePermissions = (change) => setData((current) => ({ ...current, custom: true, permissions: change(current.custom ? current.permissions : defaults) }));
    const toggle = (page, action, checked) => changePermissions((base) => togglePermission(base, allKeys, mayChange, page, action, checked));
    const setModule = (module, on) => changePermissions((base) => setModulePermissions(base, allKeys, mayChange, module, on));
    const resetPermissions = () => setData((current) => ({ ...current, custom: false, permissions: [...defaults] }));

    // A new role brings its own permissions.
    const chooseRole = (value) => setData((current) => ({ ...current, role: value, custom: false }));

    const bind = (field) => ({ id: `user-${field}`, value: data[field], onChange: (value) => setData(field, value), error: errors[field], disabled: !user.canEdit });

    const submit = (event) => {
        event.preventDefault();
        form.transform((values) => ({ ...values, property_ids: isCampRole ? values.property_ids : [] }));
        // A saved password is not shown again, so the box empties.
        form.put(route('configuration.users.update', user.id), {
            preserveScroll: true,
            onSuccess: () => {
                form.setDefaults({ ...data, password: '' });
                form.setData('password', '');
            },
        });
    };

    const readOnlyReason = user.isYou ? 'readOnlyYou' : FULL_ACCESS.includes(user.kind) ? 'readOnlyFull' : 'readOnly';
    const buttons = (
        <>
            <Button variant="outline" nativeButton={false} render={<Link href={listHref} />}>
                {t('leasing.common.cancel')}
            </Button>
            <Button type="submit" variant="brand" disabled={processing || !isDirty}>
                {processing && <Spinner data-icon="inline-start" />}
                {t('permissions.user.save')}
            </Button>
        </>
    );

    return (
        <DashboardLayout>
            <Head title={t('permissions.user.title', { name: user.name })} />

            <form noValidate onSubmit={submit} className="flex flex-1 flex-col gap-6">
                <PageHeader
                    breadcrumbs={[{ label: t('nav.configuration') }, { label: t('permissions.users.title'), href: listHref }, { label: user.name }]}
                    title={t('permissions.user.title', { name: user.name })}
                    description={t('permissions.user.description', { name: user.name })}
                    actions={user.canEdit && buttons}
                    actionsClassName="max-sm:hidden"
                />

                <FlashMessages errorKeys={['permissions', 'custom', 'is_active', 'is_staff', 'user_limit']} />

                {!user.canEdit && (
                    <Alert>
                        <InfoIcon />
                        <AlertDescription>{t(`permissions.user.${readOnlyReason}`)}</AlertDescription>
                    </Alert>
                )}

                <div className="grid items-start gap-6 xl:grid-cols-3">
                    <div className="flex min-w-0 flex-col gap-6 xl:col-span-2">
                        <FormSection title={t('permissions.addUser.details.title')} icon={UserRoundIcon} description={t('permissions.user.details.description')}>
                            <FieldGroup className="grid gap-4 sm:grid-cols-2">
                                <TextField {...bind('first_name')} label={t('permissions.users.fields.firstName')} autoComplete="off" dir="auto" />
                                <TextField {...bind('last_name')} label={t('permissions.users.fields.lastName')} autoComplete="off" dir="auto" />
                                <TextField {...bind('email')} type="email" label={t('permissions.users.fields.email')} autoComplete="off" />
                                {user.canEdit && (
                                    <PasswordField {...bind('password')} label={t('permissions.user.signIn.password')} description={t('permissions.user.signIn.hint')} />
                                )}
                            </FieldGroup>
                        </FormSection>

                        <Status user={user} />

                        {user.kind !== 'platform_admin' && (
                            <FormSection title={t('permissions.user.roleSection')} icon={ShieldCheckIcon} description={t('permissions.user.roleDescription')}>
                                <RolePicker
                                    roles={roles}
                                    value={data.role}
                                    current={user.role?.slug ?? null}
                                    allowNone={isStaff}
                                    disabled={!user.canEdit}
                                    error={errors.role}
                                    onChange={chooseRole}
                                    className="grid sm:grid-cols-2"
                                />
                            </FormSection>
                        )}

                        {isCampRole && (
                            <FormSection
                                title={t('permissions.addUser.properties')} icon={Building2Icon}
                                description={t(role.value === 'camp_boss' ? 'permissions.addUser.propertiesCampBoss' : 'permissions.addUser.propertiesAreaManager')}
                            >
                                <PropertyMultiSelect
                                    id="user-properties"
                                    label={t('permissions.addUser.propertiesLabel')}
                                    properties={properties}
                                    value={data.property_ids}
                                    disabled={!user.canEdit}
                                    error={errors.property_ids ?? errors['property_ids.0']}
                                    onChange={(ids) => setData('property_ids', ids)}
                                />
                            </FormSection>
                        )}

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
                                                {!isFull && (
                                                    <Badge variant={data.custom ? 'outline' : 'info'}>
                                                        {t(data.custom ? 'permissions.users.custom' : role ? 'permissions.users.fromRole' : 'permissions.users.fromStaff')}
                                                    </Badge>
                                                )}
                                            </span>
                                            <span className="text-sm text-pretty text-muted-foreground">
                                                {isFull
                                                    ? t('permissions.addUser.matrixSuperAdmin')
                                                    : t(data.custom ? 'permissions.addUser.permissionsChanged' : 'permissions.addUser.permissionsFrom', counts)}
                                            </span>
                                        </div>
                                    </div>

                                    {!isFull && (
                                        <div className="flex flex-col gap-3 rounded-xl bg-brand-cyan/[0.06] px-4 py-3 ring-1 ring-brand-cyan/20 sm:flex-row sm:items-center">
                                            <span className="flex min-w-0 flex-1 items-start gap-2.5 text-[0.8125rem] text-pretty">
                                                <InfoIcon className="mt-0.5 size-4 shrink-0 text-brand-ink" />
                                                {t(user.canEdit ? 'permissions.user.permissionsHint' : 'permissions.user.matrixDescription')}
                                            </span>
                                            <span className="flex shrink-0 flex-wrap gap-2">
                                                {user.canEdit && data.custom && (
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

                                {!isFull && (
                                    <CollapsibleContent>
                                        {errors.permissions && <p className="px-4 pb-3 text-sm text-destructive sm:px-5 lg:px-6">{errors.permissions}</p>}
                                        {shownModules.map((module) => (
                                            <ModuleCard
                                                key={module.key}
                                                flat
                                                module={module}
                                                shown={shown}
                                                isEditable={isEditable}
                                                mayChange={mayChange}
                                                onToggle={toggle}
                                                onModule={setModule}
                                            />
                                        ))}
                                    </CollapsibleContent>
                                )}
                            </Collapsible>
                        </Card>
                    </div>

                    <aside className="flex flex-col gap-4 xl:sticky xl:top-20 xl:max-h-[calc(100svh-6rem)] xl:overflow-y-auto xl:pb-1 [&>*]:shrink-0">
                        <Profile
                            user={user}
                            name={name}
                            email={data.email.trim()}
                            roleSlug={data.role}
                            roleName={roleName}
                            isFull={isFull}
                            isCustom={data.custom}
                            onCount={onCount}
                            total={enabledKeys.length}
                            properties={chosenProperties}
                        />
                    </aside>
                </div>

                {user.canEdit && (
                    <FormActions>
                        <span className="me-auto text-sm text-muted-foreground">{t(isDirty ? 'permissions.user.unsaved' : 'permissions.user.saved')}</span>
                        {buttons}
                    </FormActions>
                )}
            </form>
        </DashboardLayout>
    );
}
