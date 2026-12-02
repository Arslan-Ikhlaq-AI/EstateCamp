import ActionDialog from '@/Components/ActionDialog';
import DataTable from '@/Components/DataTable';
import FlashMessages from '@/Components/FlashMessages';
import PageHeader from '@/Components/PageHeader';
import RecordList, { ListEmpty, NoCompany } from '@/Components/RecordList';
import RowActions from '@/Components/RowActions';
import StatCard from '@/Components/StatCard';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, Link, router } from '@inertiajs/react';
import { ArrowRightLeftIcon, BuildingIcon, ExternalLinkIcon, IdCardIcon, PencilIcon, Trash2Icon, UserMinusIcon, UserPlusIcon, UserRoundCheckIcon, UsersRoundIcon } from 'lucide-react';
import { useState } from 'react';
import { AGREEMENT_ICONS } from './Partials/AgreementPicker';
import PlaceOccupantDialog from './Partials/PlaceOccupantDialog';

// Two letters for the avatar: the first letters of the first and last names.
const initials = (name) =>
    name
        .split(/\s+/)
        .filter(Boolean)
        .filter((part, index, parts) => index === 0 || index === parts.length - 1)
        .map((part) => part[0])
        .join('')
        .toUpperCase();

/**
 * Occupants: the people who actually live in the camps, each under a
 * client contract or a short-term rental, with filters by contract and by
 * property. People are added to a contract by name, moved, taken off or
 * removed here; nobody checks in.
 */
export default function Index({ company, filters, facets, summary, agreements = [], occupants }) {
    const { t, formatNumber } = useTranslation();
    const can = useCan();
    const [placing, setPlacing] = useState(null);
    const [removing, setRemoving] = useState(null);
    const [isRemoving, setIsRemoving] = useState(false);
    const title = t('leasing.occupants.title');
    const agreementRoute = (livesUnder) => (livesUnder.kind === 'contract' ? route('contracts.show', livesUnder.id) : route('rentals.show', livesUnder.id));

    const addButton = can('occupants.create') && (
        <Button nativeButton={false} render={<Link href={route('occupants.create')} />}>
            <UserPlusIcon data-icon="inline-start" />
            {t('leasing.occupants.add')}
        </Button>
    );

    const takeOff = (person) => router.put(route('occupants.place', person.id), { agreement: '' }, { preserveScroll: true });

    const remove = () =>
        router.delete(route('occupants.destroy', removing.id), {
            preserveScroll: true,
            onStart: () => setIsRemoving(true),
            onFinish: () => setIsRemoving(false),
            onSuccess: () => setRemoving(null),
        });

    const columns = [
        {
            id: 'person',
            header: t('leasing.occupants.columns.person'),
            cell: (person) => (
                <div className="flex min-w-0 items-center gap-3">
                    <span
                        aria-hidden
                        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-cyan/10 text-xs font-semibold tracking-wide text-brand-ink"
                    >
                        {initials(person.name)}
                    </span>
                    <div className="flex min-w-0 flex-col">
                        {can('occupants.edit') ? (
                            <Link href={route('occupants.edit', person.id)} dir="auto" className="truncate font-medium underline-offset-4 hover:text-brand-ink hover:underline">
                                {person.name}
                            </Link>
                        ) : (
                            <span dir="auto" className="truncate font-medium">
                                {person.name}
                            </span>
                        )}
                        <span className="truncate text-xs text-muted-foreground tabular-nums">{person.phone || '—'}</span>
                    </div>
                </div>
            ),
        },
        {
            id: 'id',
            header: t('leasing.occupants.columns.id'),
            cell: (person) => (
                <div className="flex flex-col">
                    <span className="font-mono text-[0.8125rem]">{person.idNumber || '—'}</span>
                    <span className="text-xs text-muted-foreground">
                        {[person.idType && t(`leasing.idTypes.${person.idType}`), person.nationality].filter(Boolean).join(' · ')}
                    </span>
                </div>
            ),
        },
        {
            id: 'livesUnder',
            header: t('leasing.occupants.columns.livesUnder'),
            cell: (person) => {
                const livesUnder = person.livesUnder;

                if (!livesUnder) {
                    return can('occupants.edit') && agreements.length > 0 ? (
                        <Button variant="outline" size="sm" onClick={() => setPlacing(person)}>
                            <AGREEMENT_ICONS.contract data-icon="inline-start" />
                            {t('leasing.occupants.actions.place')}
                        </Button>
                    ) : (
                        <span className="text-sm text-muted-foreground">{t('leasing.occupants.notOn')}</span>
                    );
                }

                const Icon = AGREEMENT_ICONS[livesUnder.kind];

                return (
                    <div className={cn('flex max-w-64 min-w-0 flex-col', !livesUnder.isRunning && 'opacity-70')}>
                        <span className="flex items-center gap-1.5">
                            <Icon className="size-3.5 shrink-0 text-brand-ink" />
                            <Link href={agreementRoute(livesUnder)} className="truncate font-medium underline-offset-4 hover:text-brand-ink hover:underline">
                                {livesUnder.number}
                            </Link>
                            {!livesUnder.isRunning && <Badge variant="outline">{t('leasing.occupants.ended')}</Badge>}
                        </span>
                        <span className="truncate text-xs text-muted-foreground" dir="auto">
                            {livesUnder.client?.name ?? t(`leasing.occupants.kinds.${livesUnder.kind}`)}
                        </span>
                    </div>
                );
            },
        },
        {
            id: 'where',
            header: t('leasing.occupants.columns.where'),
            cell: (person) =>
                person.livesUnder?.properties.length > 0 ? (
                    <span className="flex max-w-56 items-center gap-1.5 text-sm">
                        <BuildingIcon className="size-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate" dir="auto">
                            {person.livesUnder.properties.join(', ')}
                        </span>
                    </span>
                ) : (
                    <span className="text-muted-foreground">—</span>
                ),
        },
        {
            id: 'employeeNumber',
            header: t('leasing.occupants.columns.employeeNumber'),
            cell: (person) => <span className="font-mono text-[0.8125rem]">{person.employeeNumber || '—'}</span>,
        },
    ];

    return (
        <DashboardLayout>
            <Head title={title} />

            <PageHeader
                breadcrumbs={[{ label: t('nav.tenants') }, { label: title }]}
                title={title}
                count={summary?.occupants}
                description={t('leasing.occupants.description')}
                actions={company && addButton}
            />

            <FlashMessages />

            {company === null ? (
                <NoCompany icon={IdCardIcon} />
            ) : (
                <>
                    <section aria-label={t('leasing.occupants.stats.label')} className="grid gap-3 sm:grid-cols-3 sm:gap-4">
                        <StatCard
                            icon={UserRoundCheckIcon}
                            label={t('leasing.occupants.stats.living')}
                            value={formatNumber(summary.living)}
                            detail={t('leasing.occupants.stats.livingDetail', { people: formatNumber(summary.people) })}
                            meter={summary.people > 0 ? Math.min(100, (summary.living / summary.people) * 100) : undefined}
                        />
                        <StatCard
                            icon={UsersRoundIcon}
                            tone={summary.unnamed > 0 ? 'warning' : 'success'}
                            label={t('leasing.occupants.stats.unnamed')}
                            value={formatNumber(summary.unnamed)}
                            detail={summary.unnamed > 0 ? t('leasing.occupants.stats.unnamedDetail') : t('leasing.occupants.stats.unnamedNone')}
                            href={summary.unnamed > 0 && can('occupants.create') ? route('occupants.create') : undefined}
                        />
                        <StatCard
                            icon={IdCardIcon}
                            tone="violet"
                            label={t('leasing.occupants.stats.occupants')}
                            value={formatNumber(summary.occupants)}
                            detail={summary.unplaced > 0 ? t('leasing.occupants.stats.occupantsDetail', { count: summary.unplaced }) : t('leasing.occupants.stats.occupantsAllPlaced')}
                            href={summary.unplaced > 0 ? route('occupants.index', { agreements: ['none'] }) : undefined}
                        />
                    </section>

                    <RecordList
                        routeName="occupants.index"
                        filters={filters}
                        facets={{
                            agreements: facets.agreements.map((option) => ({
                                ...option,
                                label: option.value === 'none' ? t('leasing.occupants.agreements.none') : option.label,
                                icon: AGREEMENT_ICONS[option.value === 'none' ? 'none' : option.value.split(':')[0]],
                            })),
                            properties: facets.properties.map((option) => ({ ...option, icon: BuildingIcon })),
                        }}
                        labels={{ agreements: t('leasing.occupants.filters.agreements'), properties: t('leasing.occupants.filters.properties') }}
                        only={['occupants', 'facets', 'summary']}
                        paginator={occupants}
                        searchLabel={t('leasing.occupants.searchLabel')}
                        searchPlaceholder={t('leasing.occupants.searchPlaceholder')}
                        empty={<ListEmpty icon={IdCardIcon} title={t('leasing.occupants.empty.title')} description={t('leasing.occupants.empty.description')} action={addButton} />}
                    >
                        <DataTable
                            columns={columns}
                            rows={occupants.data}
                            actions={(person) => (
                                <RowActions
                                    label={person.name}
                                    items={[
                                        { label: t('leasing.occupants.actions.edit'), href: route('occupants.edit', person.id), icon: PencilIcon, permission: 'occupants.edit' },
                                        ...(agreements.length > 0
                                            ? [
                                                  {
                                                      label: person.livesUnder ? t('leasing.occupants.actions.move') : t('leasing.occupants.actions.place'),
                                                      onClick: () => setPlacing(person),
                                                      icon: ArrowRightLeftIcon,
                                                      permission: 'occupants.edit',
                                                  },
                                              ]
                                            : []),
                                        ...(person.livesUnder
                                            ? [
                                                  {
                                                      label: t('leasing.occupants.actions.openAgreement', { number: person.livesUnder.number }),
                                                      href: agreementRoute(person.livesUnder),
                                                      icon: ExternalLinkIcon,
                                                  },
                                                  { label: t('leasing.occupants.actions.takeOff'), onClick: () => takeOff(person), icon: UserMinusIcon, permission: 'occupants.edit' },
                                              ]
                                            : []),
                                        { label: t('leasing.occupants.actions.remove'), onClick: () => setRemoving(person), icon: Trash2Icon, permission: 'occupants.remove', variant: 'destructive' },
                                    ]}
                                />
                            )}
                        />
                    </RecordList>
                </>
            )}

            {placing && <PlaceOccupantDialog key={placing.id} person={placing} agreements={agreements} open onOpenChange={(open) => !open && setPlacing(null)} />}

            {removing && (
                <ActionDialog
                    open
                    onOpenChange={(open) => !open && setRemoving(null)}
                    title={t('leasing.occupants.remove.title', { name: removing.name })}
                    description={t('leasing.occupants.remove.description')}
                    submitLabel={t('leasing.occupants.remove.confirm')}
                    processing={isRemoving}
                    destructive
                    onSubmit={remove}
                />
            )}
        </DashboardLayout>
    );
}
