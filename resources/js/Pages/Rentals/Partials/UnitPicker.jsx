import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Building2Icon, CheckIcon, DoorOpenIcon, HouseIcon, LayersIcon, ListChecksIcon, StoreIcon, XIcon } from 'lucide-react';
import { useState } from 'react';

/**
 * The kinds of unit a rental can hold: the form field with the chosen ids,
 * and how one is named.
 */
export const UNIT_KINDS = {
    rooms: { field: 'room_ids', icon: DoorOpenIcon, name: (t, number) => t('leasing.lines.roomName', { room: number }) },
    apartments: { field: 'apartment_ids', icon: HouseIcon, name: (t, number) => t('leasing.lines.apartment', { number }) },
    shops: { field: 'shop_ids', icon: StoreIcon, name: (t, number) => t('leasing.lines.shop', { number }) },
};

const KINDS = Object.keys(UNIT_KINDS);

/**
 * Quick picks offered when a property has more free units of a kind than this.
 */
const FIRST_UNITS = [5, 10];

const freeUnits = (property) => KINDS.reduce((sum, kind) => sum + property[kind].length, 0);

/**
 * The property's units chosen on the form, each with its kind.
 */
export function chosenUnits(property, data) {
    return property ? KINDS.flatMap((kind) => property[kind].filter((unit) => data[UNIT_KINDS[kind].field].includes(unit.id)).map((unit) => ({ ...unit, kind }))) : [];
}

/**
 * A unit to tap in or out of the rental.
 */
function UnitChoice({ kind, unit, isChosen, onToggle, currency }) {
    const { t, formatMoney } = useTranslation();
    const { icon: Icon, name } = UNIT_KINDS[kind];

    return (
        <button
            type="button"
            aria-pressed={isChosen}
            onClick={onToggle}
            className={cn(
                'flex items-center gap-3 rounded-xl p-3 text-start ring-1 transition-shadow outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-3.5',
                isChosen ? 'bg-brand-cyan/[0.06] shadow-(--raised-shadow) ring-2 ring-brand-cyan' : 'bg-surface ring-foreground/10 hover:bg-accent',
            )}
        >
            <span
                className={cn(
                    'hidden size-9 shrink-0 items-center justify-center rounded-lg sm:flex',
                    isChosen ? 'bg-brand-cyan text-brand-navy' : 'bg-brand-cyan/10 text-brand-ink',
                )}
            >
                {isChosen ? <CheckIcon className="size-4" /> : <Icon className="size-4" />}
            </span>
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="flex items-center gap-1 truncate text-sm font-semibold">
                    {isChosen && <CheckIcon className="size-3.5 shrink-0 text-brand-ink sm:hidden" />}
                    {name(t, unit.number)}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                    {unit.capacity > 0 && (
                        <>
                            <span className="block sm:inline">{t('common.sleeps', { count: unit.capacity })}</span>
                            <span className="hidden sm:inline"> · </span>
                        </>
                    )}
                    <span className="block sm:inline">{unit.rent !== null ? formatMoney(unit.rent, currency) : t('finance.rentals.form.units.noRate')}</span>
                </span>
            </span>
        </button>
    );
}

/**
 * Buttons that choose many units of a kind at once: all of them, the first
 * few, or a whole floor; and one that clears the choice.
 */
function QuickPicks({ units, chosenIds, onChange }) {
    const { t } = useTranslation();
    const floors = [...new Set(units.map((unit) => unit.floor).filter((floor) => floor !== null))].sort((a, b) => a - b);
    const isPicked = (picked) => picked.length === chosenIds.length && picked.every((unit) => chosenIds.includes(unit.id));

    const options = [
        { key: 'all', label: t('finance.rentals.form.units.quick.all', { count: units.length }), units, icon: ListChecksIcon },
        ...FIRST_UNITS.filter((count) => count < units.length).map((count) => ({
            key: `first-${count}`,
            label: t('finance.rentals.form.units.quick.first', { count }),
            units: units.slice(0, count),
        })),
        ...(floors.length > 1
            ? floors.map((floor) => ({
                  key: `floor-${floor}`,
                  label: floor === 0 ? t('finance.rentals.form.units.quick.ground') : t('finance.rentals.form.units.quick.floor', { floor }),
                  units: units.filter((unit) => unit.floor === floor),
                  icon: LayersIcon,
              }))
            : []),
    ];

    return (
        <div role="group" aria-label={t('finance.rentals.form.units.quick.label')} className="flex flex-wrap items-center gap-2">
            {options.map((option) => (
                <Button
                    key={option.key}
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-pressed={isPicked(option.units)}
                    onClick={() => onChange(option.units.map((unit) => unit.id))}
                    className="aria-pressed:border-primary aria-pressed:bg-primary/5 aria-pressed:text-primary"
                >
                    {option.icon && <option.icon data-icon="inline-start" />}
                    {option.label}
                </Button>
            ))}
            {chosenIds.length > 0 && (
                <Button type="button" variant="ghost" size="sm" onClick={() => onChange([])}>
                    <XIcon data-icon="inline-start" />
                    {t('finance.rentals.form.units.quick.clear')}
                </Button>
            )}
        </div>
    );
}

/**
 * The property's free rooms, apartments and shops to tap, with a tab for
 * each property, a switch between the kinds and quick picks for choosing
 * many at once. A rental can take units of several kinds in one property.
 * `onChange` receives a kind's form field and its new list of ids.
 */
export default function UnitPicker({ properties, propertyId, data, onPropertyChange, onChange, error, currency }) {
    const { t, formatNumber } = useTranslation();
    const property = properties.find((item) => item.id === propertyId) ?? null;
    const [picked, setPicked] = useState(() => KINDS.find((kind) => data[UNIT_KINDS[kind].field].length > 0) ?? null);
    // Until a kind is tapped, the first one with anything free here is open.
    const kind = picked ?? KINDS.find((key) => property?.[key].length > 0) ?? 'rooms';
    const { field } = UNIT_KINDS[kind];
    const units = property?.[kind] ?? [];
    const chosenIds = data[field];
    const chosen = chosenUnits(property, data);
    const toggle = (id) => onChange(field, chosenIds.includes(id) ? chosenIds.filter((item) => item !== id) : [...chosenIds, id]);

    return (
        <Field data-invalid={error ? true : undefined}>
            <FieldLabel id="property_id-label">{t('finance.rentals.form.units.property')}</FieldLabel>
            <div role="tablist" aria-labelledby="property_id-label" className="-mx-1 flex gap-2 overflow-x-auto p-1 [scrollbar-width:thin]">
                {properties.map((item) => {
                    const isCurrent = item.id === propertyId;

                    return (
                        <button
                            key={item.id}
                            type="button"
                            role="tab"
                            aria-selected={isCurrent}
                            onClick={() => {
                                if (!isCurrent) {
                                    setPicked(null);
                                    onPropertyChange(item.id);
                                }
                            }}
                            className={cn(
                                'flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-start ring-1 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                                isCurrent ? 'bg-primary text-primary-foreground ring-primary' : 'bg-surface ring-foreground/10 hover:bg-accent',
                            )}
                        >
                            <Building2Icon className={cn('size-4 shrink-0', isCurrent ? 'text-brand-cyan' : 'text-muted-foreground')} />
                            <span className="flex flex-col leading-tight">
                                <span dir="auto" className="text-[0.8125rem] font-semibold whitespace-nowrap">
                                    {item.name}
                                </span>
                                <span className={cn('text-[0.6875rem] whitespace-nowrap', isCurrent ? 'text-white/70' : 'text-muted-foreground')}>
                                    {t('leasing.contracts.form.picker.free', { count: freeUnits(item) })}
                                </span>
                            </span>
                        </button>
                    );
                })}
            </div>

            {property && (
                <>
                    <ToggleGroup
                        variant="outline"
                        spacing={0}
                        value={[kind]}
                        onValueChange={([value]) => value && setPicked(value)}
                        aria-label={t('finance.rentals.form.units.title')}
                    >
                        {Object.entries(UNIT_KINDS).map(([key, { icon: Icon, field: ids }]) => (
                            <ToggleGroupItem key={key} value={key} className="gap-2 px-3.5 aria-pressed:bg-primary aria-pressed:text-primary-foreground">
                                <Icon data-icon="inline-start" />
                                {t(`leasing.contracts.form.picker.${key}`)}
                                {data[ids].length > 0 ? (
                                    <span className="rounded-full bg-gold px-1.5 text-[0.6875rem] leading-4 font-bold text-brand-navy tabular-nums">{formatNumber(data[ids].length)}</span>
                                ) : (
                                    <span className="text-xs opacity-70 tabular-nums">{formatNumber(property[key].length)}</span>
                                )}
                            </ToggleGroupItem>
                        ))}
                    </ToggleGroup>

                    {units.length === 0 ? (
                        <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{t(`leasing.contracts.form.picker.none.${kind}`)}</p>
                    ) : (
                        <>
                            {units.length > 1 && <QuickPicks units={units} chosenIds={chosenIds} onChange={(ids) => onChange(field, ids)} />}
                            <div className="grid grid-cols-2 gap-2 sm:gap-2.5 xl:grid-cols-3">
                                {units.map((unit) => (
                                    <UnitChoice key={unit.id} kind={kind} unit={unit} isChosen={chosenIds.includes(unit.id)} onToggle={() => toggle(unit.id)} currency={currency} />
                                ))}
                            </div>
                        </>
                    )}
                </>
            )}

            {chosen.length > 0 && !error && (
                <p className="text-sm font-medium text-brand-ink">
                    {t('finance.rentals.form.units.chosen', { count: chosen.length, units: chosen.map((unit) => UNIT_KINDS[unit.kind].name(t, unit.number)).join(', ') })}
                </p>
            )}
            <FieldError>{error}</FieldError>
        </Field>
    );
}
