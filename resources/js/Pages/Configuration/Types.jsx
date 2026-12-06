import ActionDialog from '@/Components/ActionDialog';
import FlashMessages from '@/Components/FlashMessages';
import { CHEQUE_STAGE_ICONS, ChequeNamedStatusBadge } from '@/Components/LeasingBadges';
import { MaintenanceStatusBadge } from '@/Components/MaintenanceBadges';
import { LEVEL_ICONS } from '@/Components/StaffBadges';
import PageHeader from '@/Components/PageHeader';
import StatCard from '@/Components/StatCard';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, Link, router } from '@inertiajs/react';
import { Building2Icon, CircleAlertIcon, CircleCheckIcon, CirclePauseIcon, LockIcon, MoreHorizontalIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { KINDS, typeValues } from './Partials/typeKinds';

/**
 * One type in the list: its order, name, description and slug, how many of
 * the company's records use it, whether it is offered, and its actions.
 */
function TypeRow({ kind, type, onDelete }) {
    const { t, tOr, formatNumber } = useTranslation();
    const config = KINDS[kind];
    const translated = tOr(`${config.names}.${type.slug}`, type.name);
    const LevelIcon = kind === 'staffRole' ? LEVEL_ICONS[type.level] : null;
    const ChequeStageIcon = kind === 'chequeStatus' ? CHEQUE_STAGE_ICONS[type.stage] : null;

    return (
        <li className={cn('flex flex-wrap items-center gap-4 px-4 py-4 sm:px-5 lg:px-6', !type.is_active && 'bg-muted/30')}>
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-bold text-muted-foreground tabular-nums">
                {formatNumber(type.sort_order)}
            </span>
            <span
                className={cn(
                    'flex size-10 shrink-0 items-center justify-center rounded-xl',
                    type.is_active ? 'bg-linear-to-br from-brand-cyan to-brand-navy text-white shadow-sm' : 'bg-muted text-muted-foreground',
                )}
            >
                <config.icon className="size-4.5" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{type.name}</span>
                    {translated !== type.name && <span className="text-xs text-muted-foreground" dir="auto">{translated}</span>}
                    <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.6875rem] text-muted-foreground">{type.slug}</code>
                    {type.builtIn ? (
                        <Badge variant="secondary">
                            <LockIcon data-icon="inline-start" />
                            {t('configuration.types.builtIn')}
                        </Badge>
                    ) : (
                        <Badge variant="info">
                            <Building2Icon data-icon="inline-start" />
                            {t('configuration.types.companyOwn')}
                        </Badge>
                    )}
                </span>
                {type.description && <span className="text-[0.8125rem] text-muted-foreground">{type.description}</span>}
            </div>
            {kind === 'maintenanceStatus' && (
                <span className="flex flex-col items-start gap-1">
                    <MaintenanceStatusBadge status={type} />
                    <span className="text-xs text-muted-foreground">{t(`configuration.types.stages.${type.stage}`)}</span>
                </span>
            )}
            {ChequeStageIcon && (
                <span className="flex flex-col items-start gap-1">
                    <ChequeNamedStatusBadge status={type} />
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <ChequeStageIcon aria-hidden="true" className="size-3.5" />
                        {t(`configuration.types.chequeStages.${type.stage}`)}
                    </span>
                </span>
            )}
            {LevelIcon && (
                <span className="flex flex-col items-start gap-1">
                    <Badge variant="secondary">
                        <LevelIcon data-icon="inline-start" />
                        {t(`staff.levels.${type.level}`)}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                        {t(`staff.access.levels.${type.staff_access}`)}
                        {type.app_access && ` · ${t('staff.access.appShort')}`}
                    </span>
                </span>
            )}
            <Link
                href={route(config.usageRoute, { [config.usageFilter]: [type.slug] })}
                className="text-[0.8125rem] font-medium text-brand-ink tabular-nums underline-offset-4 hover:underline"
            >
                {t(`configuration.types.${kind}.usage`, { count: type.usage })}
            </Link>
            {type.is_active ? (
                <Badge variant="success">
                    <CircleCheckIcon data-icon="inline-start" />
                    {t('configuration.types.active')}
                </Badge>
            ) : (
                <Badge variant="secondary">
                    <CirclePauseIcon data-icon="inline-start" />
                    {t('configuration.types.off')}
                </Badge>
            )}
            {type.canEdit && (
                <DropdownMenu>
                    <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={t('configuration.types.actions', { name: type.name })} />}>
                        <MoreHorizontalIcon />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-52">
                        <DropdownMenuGroup>
                            <DropdownMenuItem render={<Link href={route(`${config.route}.edit`, type.id)} />}>
                                <PencilIcon />
                                {t('configuration.types.edit')}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                                onClick={() =>
                                    router.put(route(`${config.route}.update`, type.id), { ...typeValues(kind, type), is_active: !type.is_active }, { preserveScroll: true })
                                }
                            >
                                {type.is_active ? <CirclePauseIcon /> : <CircleCheckIcon />}
                                {t(type.is_active ? 'configuration.types.switchOff' : 'configuration.types.switchOn')}
                            </DropdownMenuItem>
                        </DropdownMenuGroup>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" disabled={type.inUse} onClick={() => onDelete(type)}>
                            {type.inUse ? <LockIcon /> : <Trash2Icon />}
                            {t(type.inUse ? 'configuration.types.inUse' : 'configuration.types.delete')}
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            )}
        </li>
    );
}

/**
 * A configuration page for maintenance statuses or categories, cheque
 * statuses, or staff roles: the figures and the list in its order. A super
 * admin adds the company's own entries on their own page, and edits,
 * switches off and deletes those; the built-in ones are shared and locked.
 */
export default function Types({ kind, types, canManage, errors }) {
    const { t, formatNumber } = useTranslation();
    const config = KINDS[kind];
    const [deleting, setDeleting] = useState(null);
    const [deleteProcessing, setDeleteProcessing] = useState(false);
    const title = t(`configuration.types.${kind}.title`);

    const confirmDelete = () =>
        router.delete(route(`${config.route}.destroy`, deleting.id), {
            preserveScroll: true,
            onStart: () => setDeleteProcessing(true),
            onFinish: () => {
                setDeleteProcessing(false);
                setDeleting(null);
            },
        });

    return (
        <DashboardLayout>
            <Head title={title} />

            <PageHeader
                breadcrumbs={[{ label: t('nav.configuration') }, { label: title }]}
                title={title}
                count={types.length}
                description={t(`configuration.types.${kind}.description`)}
                actions={
                    canManage && (
                        <Button variant="brand" nativeButton={false} render={<Link href={route(`${config.route}.create`)} />}>
                            <PlusIcon data-icon="inline-start" />
                            {t(`configuration.types.${kind}.addTitle`)}
                        </Button>
                    )
                }
            />

            <FlashMessages />

            {errors?.type && (
                <Alert variant="destructive">
                    <CircleAlertIcon />
                    <AlertDescription>{errors.type}</AlertDescription>
                </Alert>
            )}

            <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
                <StatCard icon={config.icon} label={t('configuration.types.stats.total')} value={formatNumber(types.length)} detail={t('configuration.types.stats.totalDetail')} />
                <StatCard
                    icon={CircleCheckIcon}
                    tone="success"
                    label={t('configuration.types.stats.active')}
                    value={formatNumber(types.filter((type) => type.is_active).length)}
                    detail={t('configuration.types.stats.activeDetail')}
                />
                <StatCard
                    icon={LockIcon}
                    tone="gold"
                    label={t('configuration.types.stats.inUse')}
                    value={formatNumber(types.filter((type) => type.inUse).length)}
                    detail={t('configuration.types.stats.inUseDetail')}
                />
            </section>

            {!canManage && (
                <Alert>
                    <LockIcon />
                    <AlertDescription>{t('configuration.types.readOnly')}</AlertDescription>
                </Alert>
            )}

            <Card className="gap-0 overflow-hidden py-0">
                {types.length === 0 ? (
                    <Empty className="py-14">
                        <EmptyHeader>
                            <EmptyMedia variant="icon">
                                <config.icon />
                            </EmptyMedia>
                            <EmptyTitle>{t(`configuration.types.${kind}.empty`)}</EmptyTitle>
                            <EmptyDescription>{t('configuration.types.emptyDescription')}</EmptyDescription>
                        </EmptyHeader>
                    </Empty>
                ) : (
                    <ul className="flex flex-col divide-y">
                        {types.map((type) => (
                            <TypeRow key={type.id} kind={kind} type={type} onDelete={setDeleting} />
                        ))}
                    </ul>
                )}
            </Card>

            {deleting && (
                <ActionDialog
                    open
                    onOpenChange={(open) => !open && setDeleting(null)}
                    title={t('configuration.types.deleteTitle', { name: deleting.name })}
                    description={t('configuration.types.deleteDescription')}
                    submitLabel={t('configuration.types.delete')}
                    onSubmit={confirmDelete}
                    processing={deleteProcessing}
                    destructive
                />
            )}
        </DashboardLayout>
    );
}
