import FlashMessages from '@/Components/FlashMessages';
import { ListSearch } from '@/Components/ListToolbar';
import PageHeader from '@/Components/PageHeader';
import PlanAllowance from '@/Components/PlanAllowance';
import { ListEmpty } from '@/Components/RecordList';
import { StaffAvatar } from '@/Components/StaffBadges';
import StatCard from '@/Components/StatCard';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, Link } from '@inertiajs/react';
import {
    Building2Icon,
    ContactRoundIcon,
    CrownIcon,
    PencilIcon,
    PowerIcon,
    PowerOffIcon,
    SearchXIcon,
    SlidersHorizontalIcon,
    UserPlusIcon,
    UsersRoundIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { FULL_ACCESS, roleIcon, useAccessName } from './Partials/UserAccess';
import { ActiveCheckbox } from './Partials/UserStatus';

// The status filter above the list.
const FILTERS = ['all', 'active', 'inactive', 'staff'];

/**
 * One user in the list: who they are, their access and where it comes
 * from, how many permissions they have, whether they may sign in, and
 * an Edit button to their page on every row (read-only for a user the
 * signed-in user may not change).
 */
function UserRow({ user, available }) {
    const { t, formatNumber } = useTranslation();
    const accessName = useAccessName();
    const isFull = FULL_ACCESS.includes(user.kind);
    const share = available > 0 ? Math.min(100, (user.permissionCount / available) * 100) : 0;
    const source = isFull ? null : user.custom ? 'custom' : user.kind === 'staff' ? 'fromStaff' : 'fromRole';
    const RoleIcon = isFull ? CrownIcon : user.kind === 'staff' ? ContactRoundIcon : roleIcon(user.role?.slug);

    return (
        <li
            className={cn(
                'flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-muted/30 sm:px-5 lg:flex-row lg:items-center lg:gap-5 lg:px-6',
                !user.isActive && 'bg-muted/25',
            )}
        >
            <span className="flex min-w-0 flex-1 items-center gap-3">
                <span className="relative shrink-0">
                    <StaffAvatar name={user.name} className={cn(!user.isActive && 'opacity-50 grayscale')} />
                    <span
                        aria-hidden="true"
                        className={cn('absolute -end-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-card', user.isActive ? 'bg-success' : 'bg-muted-foreground/60')}
                    />
                </span>
                <span className="flex min-w-0 flex-col">
                    <span className="flex min-w-0 items-center gap-2">
                        <span dir="auto" className={cn('truncate text-sm font-medium', !user.isActive && 'text-muted-foreground')}>
                            {user.name}
                        </span>
                        {user.isYou && <Badge variant="info">{t('permissions.users.you')}</Badge>}
                        {!user.isActive && (
                            <Badge variant="destructive">
                                <PowerOffIcon data-icon="inline-start" />
                                {t('permissions.account.inactive')}
                            </Badge>
                        )}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">{user.email}</span>
                </span>
            </span>

            <span className="flex flex-wrap items-center gap-2 lg:w-60 lg:shrink-0">
                <Badge variant={isFull ? 'warning' : user.kind === 'staff' ? 'secondary' : 'info'}>
                    <RoleIcon data-icon="inline-start" />
                    {accessName(user)}
                </Badge>
                {user.camps && (
                    <Badge variant={user.camps.length === 0 ? 'destructive' : 'outline'} title={user.camps.join(', ')}>
                        <Building2Icon data-icon="inline-start" />
                        {user.camps.length === 1 ? user.camps[0] : user.camps.length === 0 ? t('permissions.users.noCamps') : t('permissions.users.camps', { count: user.camps.length })}
                    </Badge>
                )}
                {source === 'custom' && (
                    <Badge variant="outline">
                        <SlidersHorizontalIcon data-icon="inline-start" />
                        {t('permissions.users.custom')}
                    </Badge>
                )}
            </span>

            <span className="flex flex-col gap-1.5 lg:w-40 lg:shrink-0">
                <span className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium tabular-nums">
                        {isFull ? t('permissions.users.everything') : t('permissions.users.count', { count: formatNumber(user.permissionCount), total: formatNumber(available) })}
                    </span>
                    {source && <span className="truncate text-muted-foreground">{t(`permissions.users.${source}`)}</span>}
                </span>
                <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <span
                        className={cn('block h-full rounded-full bg-linear-to-r from-brand-cyan to-brand-navy rtl:bg-linear-to-l', isFull && 'from-brand-sun to-gold')}
                        style={{ width: `${isFull ? 100 : share}%` }}
                    />
                </span>
            </span>

            <span className="flex items-center justify-between gap-4 lg:contents">
                <span className="flex items-center lg:w-24 lg:shrink-0 lg:justify-center">
                    <ActiveCheckbox user={user} />
                </span>

                <span className="flex lg:w-24 lg:shrink-0 lg:justify-end">
                    <Button variant="outline" size="sm" nativeButton={false} render={<Link href={route('configuration.users.edit', user.id)} />}>
                        <PencilIcon data-icon="inline-start" />
                        {t('permissions.users.open')}
                    </Button>
                </span>
            </span>
        </li>
    );
}

/**
 * The company's users: first how many there are (who can sign in, super
 * admins, area managers and camp bosses), then everyone, searchable and filtered by status, each
 * with boxes to switch them off (asking first) or back on, and the way to
 * add a user. Adding a user and each user's page open on their own.
 */
export default function Users({ users, available, userAllowance }) {
    const { t, formatNumber } = useTranslation();
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState('all');
    const title = t('permissions.users.title');

    const activeCount = users.filter((user) => user.isActive).length;
    const adminCount = users.filter((user) => FULL_ACCESS.includes(user.kind)).length;
    const staffCount = users.filter((user) => user.isStaff).length;
    const areaManagerCount = users.filter((user) => user.role?.slug === 'area_manager').length;
    const campBossCount = users.filter((user) => user.role?.slug === 'camp_boss').length;

    const shown = useMemo(() => {
        const term = search.trim().toLowerCase();

        return users.filter((user) => {
            const matchesFilter =
                filter === 'all' || (filter === 'active' && user.isActive) || (filter === 'inactive' && !user.isActive) || (filter === 'staff' && user.isStaff);

            return matchesFilter && (term === '' || user.name.toLowerCase().includes(term) || user.email.toLowerCase().includes(term));
        });
    }, [users, search, filter]);

    const filterCounts = { all: users.length, active: activeCount, inactive: users.length - activeCount, staff: staffCount };

    const addButton = (
        <Button variant="brand" nativeButton={false} render={<Link href={route('configuration.users.create')} />}>
            <UserPlusIcon data-icon="inline-start" />
            {t('permissions.users.add')}
        </Button>
    );

    return (
        <DashboardLayout>
            <Head title={title} />

            <PageHeader breadcrumbs={[{ label: t('nav.configuration') }, { label: title }]} title={title} count={users.length} description={t('permissions.users.description')} actions={addButton} />

            <FlashMessages />
            <PlanAllowance kind="users" allowance={userAllowance} />

            <section aria-label={t('permissions.users.analysis.title')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                <StatCard
                    icon={UsersRoundIcon}
                    label={t('permissions.users.stats.users')}
                    value={formatNumber(users.length)}
                    detail={t('permissions.users.stats.activeDetail', { count: formatNumber(activeCount) })}
                    meter={users.length > 0 ? (activeCount / users.length) * 100 : 0}
                />
                <StatCard icon={CrownIcon} tone="gold" label={t('permissions.users.stats.admins')} value={formatNumber(adminCount)} detail={t('permissions.users.stats.adminsDetail')} />
                <StatCard
                    icon={roleIcon('area_manager')}
                    tone="violet"
                    label={t('permissions.users.stats.areaManagers')}
                    value={formatNumber(areaManagerCount)}
                    detail={t('permissions.users.stats.areaManagersDetail')}
                />
                <StatCard
                    icon={roleIcon('camp_boss')}
                    tone="success"
                    label={t('permissions.users.stats.campBosses')}
                    value={formatNumber(campBossCount)}
                    detail={t('permissions.users.stats.campBossesDetail')}
                />
            </section>

            <Card className="gap-0 overflow-hidden py-0">
                {users.length === 0 ? (
                    <ListEmpty icon={UsersRoundIcon} title={t('permissions.users.empty.title')} description={t('permissions.users.empty.description')} action={addButton} />
                ) : (
                    <>
                        <div className="flex flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5 lg:px-6">
                            <ToggleGroup
                                aria-label={t('permissions.users.filters.label')}
                                variant="outline"
                                spacing={0}
                                value={[filter]}
                                onValueChange={([value]) => value && setFilter(value)}
                                className="flex-wrap"
                            >
                                {FILTERS.map((option) => (
                                    <ToggleGroupItem key={option} value={option}>
                                        {option === 'active' && <PowerIcon data-icon="inline-start" />}
                                        {option === 'inactive' && <PowerOffIcon data-icon="inline-start" />}
                                        {option === 'staff' && <ContactRoundIcon data-icon="inline-start" />}
                                        {t(`permissions.users.filters.${option}`)}
                                        <span className="text-muted-foreground tabular-nums">{formatNumber(filterCounts[option])}</span>
                                    </ToggleGroupItem>
                                ))}
                            </ToggleGroup>
                            <ListSearch id="users-search" value={search} onChange={setSearch} placeholder={t('permissions.users.searchPlaceholder')} label={t('permissions.users.searchPlaceholder')} />
                        </div>
                        {shown.length === 0 ? (
                            <ListEmpty icon={SearchXIcon} title={t('permissions.users.noMatch.title')} description={t('permissions.users.noMatch.description')} />
                        ) : (
                            <ul className="flex flex-col divide-y">
                                {shown.map((user) => (
                                    <UserRow key={user.id} user={user} available={available} />
                                ))}
                            </ul>
                        )}
                    </>
                )}
            </Card>
        </DashboardLayout>
    );
}
