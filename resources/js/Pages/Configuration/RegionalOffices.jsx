import ActionDialog from '@/Components/ActionDialog';
import FlashMessages from '@/Components/FlashMessages';
import PageHeader from '@/Components/PageHeader';
import { NoCompany } from '@/Components/RecordList';
import StatCard from '@/Components/StatCard';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { useCan } from '@/hooks/use-can';
import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { countryNameIn, flagOf } from '@/lib/places';
import { cn } from '@/lib/utils';
import { Head, Link, router } from '@inertiajs/react';
import {
    Building2Icon,
    CircleCheckIcon,
    CirclePauseIcon,
    ContactRoundIcon,
    LockIcon,
    MailIcon,
    MapPinIcon,
    MapPinnedIcon,
    MoreHorizontalIcon,
    PencilIcon,
    PhoneIcon,
    PlusIcon,
    Trash2Icon,
} from 'lucide-react';
import { useState } from 'react';

// How many of an office's properties are named on its card before "+ n more".
const NAMED_PROPERTIES = 4;

/**
 * A figure on an office card, such as its properties or staff, linking to them.
 */
function OfficeFigure({ icon: Icon, label, href }) {
    const content = (
        <>
            <Icon className="size-4 text-brand-ink" />
            {label}
        </>
    );

    return href ? (
        <Link href={href} className="flex items-center gap-1.5 text-[0.8125rem] font-medium tabular-nums underline-offset-4 hover:underline">
            {content}
        </Link>
    ) : (
        <span className="flex items-center gap-1.5 text-[0.8125rem] font-medium tabular-nums">{content}</span>
    );
}

/**
 * One office: its name, code and status, where it is and how to reach it,
 * the properties it looks after and the staff working there, and its actions.
 */
function OfficeCard({ office, canManage, onDelete }) {
    const { t, locale } = useTranslation();
    const place = [office.city, office.country_code && countryNameIn(office.country_code, LOCALES[locale].intl)].filter(Boolean).join(', ');
    const more = office.properties.length - NAMED_PROPERTIES;

    return (
        <Card className={cn('gap-0 py-0', !office.is_active && 'bg-muted/30')}>
            <CardContent className="flex flex-col gap-4 p-5">
                <div className="flex items-start gap-3">
                    <span
                        className={cn(
                            'flex size-11 shrink-0 items-center justify-center rounded-xl',
                            office.is_active ? 'bg-linear-to-br from-brand-cyan to-brand-navy text-white shadow-sm' : 'bg-muted text-muted-foreground',
                        )}
                    >
                        <MapPinnedIcon className="size-5" />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="flex flex-wrap items-center gap-2">
                            <span dir="auto" className="truncate text-base font-semibold">
                                {office.name}
                            </span>
                            {office.code && <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.6875rem] text-muted-foreground">{office.code}</code>}
                        </span>
                        {office.is_active ? (
                            <Badge variant="success" className="w-fit">
                                <CircleCheckIcon data-icon="inline-start" />
                                {t('staff.offices.active')}
                            </Badge>
                        ) : (
                            <Badge variant="secondary" className="w-fit">
                                <CirclePauseIcon data-icon="inline-start" />
                                {t('staff.offices.off')}
                            </Badge>
                        )}
                    </div>
                    {canManage && (
                        <DropdownMenu>
                            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={t('staff.offices.actions', { name: office.name })} />}>
                                <MoreHorizontalIcon />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56">
                                <DropdownMenuGroup>
                                    <DropdownMenuItem render={<Link href={route('configuration.regional-offices.edit', office.id)} />}>
                                        <PencilIcon />
                                        {t('staff.offices.edit')}
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                        onClick={() =>
                                            router.put(
                                                route('configuration.regional-offices.update', office.id),
                                                { ...office, is_active: !office.is_active, properties: undefined },
                                                { preserveScroll: true },
                                            )
                                        }
                                    >
                                        {office.is_active ? <CirclePauseIcon /> : <CircleCheckIcon />}
                                        {t(office.is_active ? 'staff.offices.switchOff' : 'staff.offices.switchOn')}
                                    </DropdownMenuItem>
                                </DropdownMenuGroup>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem variant="destructive" disabled={office.inUse} onClick={() => onDelete(office)}>
                                    {office.inUse ? <LockIcon /> : <Trash2Icon />}
                                    {t(office.inUse ? 'staff.offices.inUse' : 'staff.offices.delete')}
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    )}
                </div>

                <dl className="flex flex-col gap-1.5 text-[0.8125rem] text-muted-foreground">
                    <div className="flex items-start gap-2" dir="auto">
                        <MapPinIcon className="mt-0.5 size-3.5 shrink-0" />
                        <dt className="sr-only">{t('staff.offices.fields.address')}</dt>
                        <dd>
                            {office.country_code && <span aria-hidden="true">{flagOf(office.country_code)} </span>}
                            {[office.address, place].filter(Boolean).join(' · ') || t('staff.offices.card.noAddress')}
                        </dd>
                    </div>
                    {office.phone && (
                        <div className="flex items-center gap-2 tabular-nums">
                            <PhoneIcon className="size-3.5 shrink-0" />
                            <dt className="sr-only">{t('staff.offices.fields.phone')}</dt>
                            <dd>
                                <a href={`tel:${office.phone}`} className="hover:text-foreground">
                                    {office.phone}
                                </a>
                            </dd>
                        </div>
                    )}
                    {office.email && (
                        <div className="flex items-center gap-2">
                            <MailIcon className="size-3.5 shrink-0" />
                            <dt className="sr-only">{t('staff.offices.fields.email')}</dt>
                            <dd className="truncate">
                                <a href={`mailto:${office.email}`} className="hover:text-foreground">
                                    {office.email}
                                </a>
                            </dd>
                        </div>
                    )}
                </dl>

                {office.properties.length > 0 && (
                    <ul className="flex flex-wrap gap-1.5">
                        {office.properties.slice(0, NAMED_PROPERTIES).map((property) => (
                            <li key={property.id}>
                                <Link href={route('properties.show', property.id)} className="flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs font-medium hover:bg-muted/70" dir="auto">
                                    <Building2Icon className="size-3 text-muted-foreground" />
                                    {property.name}
                                </Link>
                            </li>
                        ))}
                        {more > 0 && <li className="px-1 py-1 text-xs text-muted-foreground">{t('staff.offices.card.more', { count: more })}</li>}
                    </ul>
                )}
            </CardContent>
            <CardFooter className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t px-5 py-3">
                <OfficeFigure icon={Building2Icon} label={t('staff.offices.card.properties', { count: office.propertyCount })} />
                <OfficeFigure icon={ContactRoundIcon} label={t('staff.offices.staff', { count: office.staffCount })} href={route('staff.index', { workplace: [`office:${office.id}`] })} />
            </CardFooter>
        </Card>
    );
}

/**
 * The company's regional offices as cards: the figures, each office with
 * its place, contacts, properties and staff, and (for someone who may
 * manage them) adding and editing on their own page, switching off and
 * deleting. Each company keeps its own.
 */
export default function RegionalOffices({ company, offices, propertyCount }) {
    const { t, formatNumber } = useTranslation();
    const canManage = useCan()('regional_offices.manage');
    const [deleting, setDeleting] = useState(null);
    const [deleteProcessing, setDeleteProcessing] = useState(false);
    const title = t('staff.offices.title');
    const covered = offices.reduce((total, office) => total + office.propertyCount, 0);

    const addButton = canManage && (
        <Button variant="brand" nativeButton={false} render={<Link href={route('configuration.regional-offices.create')} />}>
            <PlusIcon data-icon="inline-start" />
            {t('staff.offices.add')}
        </Button>
    );

    const confirmDelete = () =>
        router.delete(route('configuration.regional-offices.destroy', deleting.id), {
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
                count={company ? offices.length : undefined}
                description={t('staff.offices.description')}
                actions={company && addButton}
            />

            <FlashMessages errorKeys={['office']} />

            {company === null ? (
                <NoCompany icon={MapPinnedIcon} />
            ) : (
                <>
                    <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                        <StatCard icon={MapPinnedIcon} label={t('staff.offices.stats.total')} value={formatNumber(offices.length)} detail={t('staff.offices.stats.totalDetail')} />
                        <StatCard
                            icon={CircleCheckIcon}
                            tone="success"
                            label={t('staff.offices.stats.active')}
                            value={formatNumber(offices.filter((office) => office.is_active).length)}
                            detail={t('staff.offices.stats.activeDetail')}
                        />
                        <StatCard
                            icon={Building2Icon}
                            label={t('staff.offices.stats.properties')}
                            value={`${formatNumber(covered)} / ${formatNumber(propertyCount)}`}
                            detail={t('staff.offices.stats.propertiesDetail')}
                        />
                        <StatCard
                            icon={ContactRoundIcon}
                            tone="gold"
                            label={t('staff.offices.stats.staff')}
                            value={formatNumber(offices.reduce((total, office) => total + office.staffCount, 0))}
                            detail={t('staff.offices.stats.staffDetail')}
                            href={route('staff.index', { level: ['regional'] })}
                        />
                    </section>

                    {offices.length === 0 ? (
                        <Card>
                            <Empty className="py-14">
                                <EmptyHeader>
                                    <EmptyMedia variant="icon">
                                        <MapPinnedIcon />
                                    </EmptyMedia>
                                    <EmptyTitle>{t('staff.offices.empty.title')}</EmptyTitle>
                                    <EmptyDescription>{t('staff.offices.empty.description')}</EmptyDescription>
                                </EmptyHeader>
                                {addButton && <EmptyContent>{addButton}</EmptyContent>}
                            </Empty>
                        </Card>
                    ) : (
                        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                            {offices.map((office) => (
                                <OfficeCard key={office.id} office={office} canManage={canManage} onDelete={setDeleting} />
                            ))}
                        </section>
                    )}
                </>
            )}

            {deleting && (
                <ActionDialog
                    open
                    onOpenChange={(open) => !open && setDeleting(null)}
                    title={t('staff.offices.deleteTitle', { name: deleting.name })}
                    description={t('staff.offices.deleteDescription')}
                    submitLabel={t('staff.offices.delete')}
                    onSubmit={confirmDelete}
                    processing={deleteProcessing}
                    destructive
                />
            )}
        </DashboardLayout>
    );
}
