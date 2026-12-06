import { useRoomPlacement } from '@/Pages/Rooms/Partials/RoomBits';
import { Badge } from '@/components/ui/badge';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { Building2Icon, DoorOpenIcon, HouseIcon, StoreIcon } from 'lucide-react';

const UNIT_ICONS = { room: DoorOpenIcon, apartment: HouseIcon, shop: StoreIcon };

/**
 * How many rooms, apartments and shops a set of contract lines rents, and
 * how many people the rooms sleep.
 *
 * @return {{ properties: number, rooms: number, capacity: number, apartments: number, shops: number }}
 */
export function holdingTotals(lines) {
    return {
        properties: new Set(lines.map((line) => line.property.id)).size,
        rooms: new Set(lines.filter((line) => line.roomId).map((line) => line.roomId)).size,
        capacity: lines.reduce((sum, line) => sum + (line.capacity ?? 0), 0),
        apartments: lines.filter((line) => line.unitType === 'apartment').length,
        shops: lines.filter((line) => line.unitType === 'shop').length,
    };
}

/**
 * The totals in words, leaving out kinds there are none of.
 */
export function useHoldingSummary() {
    const { t } = useTranslation();

    return (totals) =>
        [
            totals.rooms > 0 && t('propertyShow.clients.rooms', { count: totals.rooms }),
            totals.capacity > 0 && t('common.sleeps', { count: totals.capacity }),
            totals.apartments > 0 && t('propertyShow.clients.apartments', { count: totals.apartments }),
            totals.shops > 0 && t('propertyShow.clients.shops', { count: totals.shops }),
        ]
            .filter(Boolean)
            .join(' · ');
}

/**
 * Contract lines as one card per property: each room (with its block, floor
 * and how many it sleeps), apartment and shop, its monthly amount and, with
 * `showContract`, the contract it is rented under. A rental's rooms come as
 * lines too, with `showRates` off: its rent is for the rooms together.
 */
export default function PropertyHoldings({ lines, currency, showContract = false, showRates = true }) {
    const { t, formatMoney } = useTranslation();
    const summary = useHoldingSummary();
    const placement = useRoomPlacement();
    const can = useCan();
    const properties = [];

    lines.forEach((line) => {
        const group = properties.find((item) => item.property.id === line.property.id);

        if (group) {
            group.lines.push(line);
        } else {
            properties.push({ property: line.property, lines: [line] });
        }
    });

    if (properties.length === 0) {
        return <p className="text-sm text-muted-foreground">{t('leasing.holdings.empty')}</p>;
    }

    return (
        <div className="@container">
            <div className={cn('grid gap-4', properties.length > 1 && '@3xl:grid-cols-2')}>
                {properties.map(({ property, lines: propertyLines }) => (
                    <section key={property.id} className="@container/property flex flex-col overflow-hidden rounded-xl ring-1 ring-foreground/[0.08]">
                        <header className="flex items-start gap-3 border-b bg-muted/40 px-4 py-3">
                            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-brand-cyan to-brand-navy text-white">
                                <Building2Icon className="size-4" />
                            </span>
                            <div className="flex min-w-0 flex-1 flex-col leading-tight">
                                <Link href={route('properties.show', property.id)} dir="auto" className="truncate text-sm font-semibold hover:text-brand-ink">
                                    {property.name}
                                </Link>
                                <span className="truncate text-xs text-muted-foreground">
                                    <span className="font-mono">{property.code}</span> · {summary(holdingTotals(propertyLines))}
                                </span>
                            </div>
                            {showRates && (
                                <span className="text-sm font-bold tabular-nums">
                                    {formatMoney(
                                        propertyLines.reduce((sum, line) => sum + line.monthlyRate, 0),
                                        currency,
                                    )}
                                </span>
                            )}
                        </header>
                        <ul className={cn('grid gap-2 p-2.5', showContract ? '@2xl/property:grid-cols-2' : '@xl/property:grid-cols-2 @4xl/property:grid-cols-3')}>
                            {propertyLines.map((line) => {
                                const Icon = UNIT_ICONS[line.unitType];
                                const label = {
                                    room: t('leasing.lines.roomName', { room: line.roomNumber }),
                                    apartment: t('leasing.lines.apartment', { number: line.apartmentNumber }),
                                    shop: t('leasing.lines.shop', { number: line.shopNumber }),
                                }[line.unitType];
                                const detail = [
                                    t(`leasing.unitTypes.${line.unitType}`),
                                    line.unitType === 'room' && placement({ block: line.roomBlock, floor: line.roomFloor }),
                                    line.capacity > 0 && t('common.sleeps', { count: line.capacity }),
                                ]
                                    .filter(Boolean)
                                    .join(' · ');

                                return (
                                    <li key={line.id} className="flex min-w-0 items-center gap-3 rounded-lg bg-muted/30 px-3 py-2 ring-1 ring-foreground/[0.05]">
                                        <Icon className="size-4 shrink-0 text-muted-foreground" />
                                        <div className="flex min-w-0 flex-1 flex-col leading-tight">
                                            {line.unitType === 'room' && line.roomId && can('rooms.view') ? (
                                                <Link href={route('rooms.show', line.roomId)} className="truncate text-[0.8125rem] font-medium underline-offset-4 hover:text-brand-ink hover:underline">
                                                    {label}
                                                </Link>
                                            ) : (
                                                <span className="truncate text-[0.8125rem] font-medium">{label}</span>
                                            )}
                                            <span className="text-xs text-pretty text-muted-foreground">{detail}</span>
                                        </div>
                                        {showContract && line.contract && (
                                            <Badge
                                                variant={line.contract.status === 'active' ? 'info' : 'secondary'}
                                                render={<Link href={route('contracts.show', line.contract.id)} />}
                                            >
                                                {line.contract.number}
                                            </Badge>
                                        )}
                                        {showRates && <span className="text-[0.8125rem] tabular-nums">{formatMoney(line.monthlyRate, currency)}</span>}
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                ))}
            </div>
        </div>
    );
}
