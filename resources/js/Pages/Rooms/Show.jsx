import FlashMessages from '@/Components/FlashMessages';
import PageHeader from '@/Components/PageHeader';
import StatCard from '@/Components/StatCard';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { Head, Link } from '@inertiajs/react';
import {
    ArrowLeftIcon,
    BanknoteIcon,
    Building2Icon,
    DoorOpenIcon,
    PencilIcon,
    RulerIcon,
    UsersIcon,
    WrenchIcon,
} from 'lucide-react';
import { AvailabilityBadge, RoomStatusBadge, useRoomPlacement } from './Partials/RoomBits';
import { AMENITY_ICONS } from './Partials/roomOptions';

/**
 * Label and value pairs in a two-column grid; a missing value shows a dash.
 */
function DetailList({ rows, columns = 'sm:grid-cols-2' }) {
    return (
        <dl className={`grid gap-x-6 gap-y-4 ${columns}`}>
            {rows.map((row) => (
                <div key={row.label} className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-xs text-muted-foreground">{row.label}</dt>
                    <dd className="truncate text-sm font-medium">{row.value ?? '—'}</dd>
                </div>
            ))}
        </dl>
    );
}

function Section({ title, description, children }) {
    return (
        <Card>
            <CardHeader className="border-b">
                <CardTitle>{title}</CardTitle>
                {description && <CardDescription>{description}</CardDescription>}
            </CardHeader>
            <CardContent>{children}</CardContent>
        </Card>
    );
}

export default function Show({ room, currency }) {
    const { t, formatCurrency, formatNumber, formatDate } = useTranslation();
    const can = useCan();
    const placement = useRoomPlacement();
    const title = t('roomList.room', { number: room.number });
    const money = (amount) => (amount === null ? null : formatCurrency(amount, currency));
    const floor = room.floor === null ? null : Number(room.floor) === 0 ? t('roomList.ground') : formatNumber(room.floor);
    const occupancy =
        room.status !== 'active' ? t('roomShow.stats.outOfService') : room.occupied ? t('roomList.occupied') : t('roomList.vacant');

    return (
        <DashboardLayout>
            <Head title={title} />

            <PageHeader
                breadcrumbs={[
                    { label: t('nav.properties'), href: route('properties.index') },
                    { label: t('roomList.title'), href: route('rooms.index') },
                    { label: title },
                ]}
                title={title}
                badge={<RoomStatusBadge status={room.status} />}
                description={
                    <span className="flex flex-wrap items-center gap-x-2">
                        <Building2Icon className="size-4 shrink-0" />
                        <span dir="auto">{room.property.name}</span>
                        {placement(room) && <span aria-hidden="true">·</span>}
                        {placement(room)}
                    </span>
                }
                actions={
                    <>
                        <Button variant="outline" nativeButton={false} render={<Link href={route('rooms.index')} />}>
                            <ArrowLeftIcon data-icon="inline-start" className="rtl:rotate-180" />
                            {t('roomShow.back')}
                        </Button>
                        {can('maintenance.create') && (
                            <Button
                                variant="outline"
                                nativeButton={false}
                                render={<Link href={route('maintenance.create', { property: room.property.id, room: room.id })} />}
                            >
                                <WrenchIcon data-icon="inline-start" />
                                {t('maintenance.reportProblem')}
                            </Button>
                        )}
                        {can('rooms.edit') && (
                            <Button nativeButton={false} render={<Link href={route('rooms.edit', room.id)} />}>
                                <PencilIcon data-icon="inline-start" />
                                {t('roomShow.edit')}
                            </Button>
                        )}
                    </>
                }
            />

            <FlashMessages />

            <section aria-label={t('roomShow.summary')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                <StatCard
                    icon={BanknoteIcon}
                    label={t('roomShow.stats.rent')}
                    value={money(room.monthlyRent) ?? '—'}
                    detail={t('roomShow.stats.rentDetail')}
                />
                <StatCard
                    icon={UsersIcon}
                    label={t('roomShow.stats.capacity')}
                    value={formatNumber(room.capacity)}
                    detail={t('roomShow.stats.capacityDetail')}
                />
                <StatCard
                    icon={RulerIcon}
                    label={t('roomShow.stats.area')}
                    value={room.areaSqm ? `${formatNumber(room.areaSqm)} m²` : '—'}
                    detail={t('roomShow.stats.areaDetail')}
                />
                <StatCard
                    icon={DoorOpenIcon}
                    label={t('roomShow.stats.occupancy')}
                    value={occupancy}
                    detail={t('roomShow.stats.occupancyDetail')}
                />
            </section>

            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem] 2xl:grid-cols-[minmax(0,1fr)_24rem]">
                <div className="flex min-w-0 flex-col gap-6">
                    <Section title={t('roomShow.sections.details.title')} description={t('roomShow.sections.details.description')}>
                        <DetailList
                            rows={[
                                { label: t('roomForm.fields.property'), value: `${room.property.name} · ${room.property.code}` },
                                { label: t('roomForm.fields.roomNumber'), value: room.number },
                                { label: t('roomForm.fields.block'), value: room.block },
                                { label: t('roomForm.fields.floor'), value: floor },
                                { label: t('roomForm.fields.capacity'), value: t('common.sleeps', { count: room.capacity }) },
                                {
                                    label: t('roomForm.fields.occupied'),
                                    value: room.status === 'active' ? <AvailabilityBadge room={room} /> : occupancy,
                                },
                            ]}
                        />
                    </Section>

                    <Section title={t('roomShow.sections.amenities.title')} description={t('roomShow.sections.amenities.description')}>
                        {room.amenities.length === 0 ? (
                            <p className="text-sm text-muted-foreground">{t('roomShow.noAmenities')}</p>
                        ) : (
                            <ul className="flex flex-wrap gap-2">
                                {room.amenities.map((amenity) => {
                                    const Icon = AMENITY_ICONS[amenity];

                                    return (
                                        <li key={amenity}>
                                            <Badge variant="outline" className="h-7 gap-1.5 rounded-full px-3 text-[0.875rem] font-normal">
                                                {Icon && <Icon data-icon="inline-start" />}
                                                {t(`amenities.${amenity}`)}
                                            </Badge>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </Section>

                    <Section title={t('roomShow.sections.photos.title')}>
                        {room.photos.length === 0 ? (
                            <p className="text-sm text-muted-foreground">{t('roomShow.noPhotos')}</p>
                        ) : (
                            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                                {room.photos.map((photo, index) => (
                                    <li key={photo.id} className="aspect-[4/3] overflow-hidden rounded-lg bg-muted ring-1 ring-foreground/[0.07]">
                                        <a href={photo.url} target="_blank" rel="noreferrer" className="block size-full">
                                            <img
                                                src={photo.url}
                                                alt={t('roomShow.photo', { number: index + 1, room: room.number })}
                                                loading="lazy"
                                                className="size-full object-cover"
                                            />
                                        </a>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Section>

                    <Section title={t('roomShow.sections.notes.title')}>
                        {room.notes ? (
                            <p dir="auto" className="text-sm leading-relaxed whitespace-pre-line">{room.notes}</p>
                        ) : (
                            <p className="text-sm text-muted-foreground">{t('roomShow.noNotes')}</p>
                        )}
                    </Section>
                </div>

                <div className="flex flex-col gap-6">
                    <Section title={t('roomShow.sections.pricing.title')} description={t('roomShow.sections.pricing.description')}>
                        <DetailList
                            columns="grid-cols-1"
                            rows={[
                                { label: t('roomForm.fields.rent'), value: money(room.monthlyRent) },
                                {
                                    label: t('roomShow.annual'),
                                    value: room.monthlyRent === null ? null : money(room.monthlyRent * 12),
                                },
                            ]}
                        />
                    </Section>

                    <Section title={t('roomShow.sections.record.title')}>
                        <DetailList
                            columns="grid-cols-1"
                            rows={[
                                { label: t('roomShow.added'), value: formatDate(room.createdAt) },
                                { label: t('roomShow.updated'), value: formatDate(room.updatedAt) },
                            ]}
                        />
                    </Section>
                </div>
            </div>
        </DashboardLayout>
    );
}
