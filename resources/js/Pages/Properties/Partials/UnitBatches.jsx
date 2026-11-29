import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { defaultRoomTypeId } from '@/Pages/Rooms/Partials/roomOptions';
import { BlocksIcon, DoorOpenIcon, HouseIcon, LayersIcon, ListOrderedIcon, PlusIcon, StoreIcon, Trash2Icon } from 'lucide-react';
import { useRef, useState } from 'react';
import SavedUnits, { isNewUnit } from './SavedUnits';
import { blockIndex, blockName, compareUnitNumbers, defaultPrefix, firstNumber, MAX_BATCH_SIZE, unitCount, unitNumbers } from '@/lib/unitNumbering';

const KINDS = {
    rooms: { icon: DoorOpenIcon, fallback: '101' },
    shops: { icon: StoreIcon, fallback: 'S-01' },
    apartments: { icon: HouseIcon, fallback: 'A-101' },
};

const KIND_KEYS = Object.keys(KINDS);

/**
 * Units are added one row per floor, one row per block, or simply in
 * batches of alike units numbered up from a first number (such as 180
 * rooms from 101). `field` is the batch field that holds the row's floor or
 * block; simple batches have neither.
 */
const MODES = {
    floor: { icon: LayersIcon, field: 'floor_number' },
    block: { icon: BlocksIcon, field: 'block' },
    simple: { icon: ListOrderedIcon, field: null },
};

/**
 * What a row asks for between the prefix and the area, by kind.
 */
const EXTRA_FIELDS = {
    rooms: [{ field: 'capacity', label: 'capacity', min: 1, max: 100 }],
    shops: [],
    apartments: [{ field: 'bedrooms', label: 'bedrooms', min: 0, max: 20 }],
};

/**
 * A row's columns once it fits on one line: the row number, its fields and
 * the remove button. Written out in full so Tailwind finds them.
 */
const ROW_COLUMNS = {
    3: '@2xl:grid-cols-[2.25rem_repeat(3,minmax(0,1fr))_2rem]',
    4: '@2xl:grid-cols-[2.25rem_repeat(4,minmax(0,1fr))_2rem]',
    5: '@2xl:grid-cols-[2.25rem_repeat(5,minmax(0,1fr))_2rem]',
};

/**
 * The most floors or blocks units can be added in (the server allows no
 * more).
 */
const MAX_ROWS = 100;

export const emptyUnits = () => ({ rooms: [], shops: [], apartments: [] });

const withFirstNumber = (batch) => ({ ...batch, first_number: firstNumber(batch.prefix, batch.count) });

/**
 * Where new floor and block rows start: on the floor above the property's
 * highest saved floor and in the block after its last saved block, or on
 * floor 1 and in block A.
 */
function firstPlaces(saved) {
    const floors = saved.map((unit) => unit.floor_number).filter(Number.isInteger);
    const blocks = saved.map((unit) => blockIndex(unit.block)).filter((index) => index !== null);

    return { floor: floors.length > 0 ? Math.max(...floors) + 1 : 1, block: blocks.length > 0 ? Math.max(...blocks) + 1 : 0 };
}

const NO_SAVED_PLACES = firstPlaces([]);

/**
 * The floors (or blocks) the property's saved units are on, whatever their
 * kind, each with the floor and block a unit added there gets: those of the
 * highest-numbered unit there. Shops can then be added on the floors the
 * rooms are on.
 */
function savedPlaces(saved, mode) {
    if (!saved || mode === 'simple') {
        return [];
    }

    const places = new Map();

    Object.values(saved)
        .flat()
        .sort((a, b) => compareUnitNumbers(a.number, b.number))
        .forEach((unit) => {
            const value = String(unit[MODES[mode].field] ?? '').trim();

            if (value !== '') {
                places.set(value, { floor_number: unit.floor_number, block: unit.block });
            }
        });

    return [...places.entries()].map(([place, template]) => ({ place, ...template }));
}

/**
 * A row with no count adds nothing: the server skips it.
 */
const hasCount = (batch) => !['', null, undefined].includes(batch.count) && Number(batch.count) !== 0;

/**
 * The floor or block after the last row: the next floor up, the next block
 * letter, or one counted from the number of rows after `start` (see
 * firstPlaces).
 */
function nextPlace(mode, batches, start) {
    const last = batches[batches.length - 1];

    if (mode === 'floor') {
        const floor = String(last?.floor_number ?? '').trim();

        return floor !== '' && Number.isInteger(Number(floor)) ? String(Number(floor) + 1) : String(start.floor + batches.length);
    }

    const index = blockIndex(last?.block);

    return blockName(index === null ? start.block + batches.length : index + 1);
}

/**
 * Where a new simple batch starts: after the previous batch, after the
 * property's highest-numbered unit, or at a sensible first number.
 */
function nextFirstNumber(kind, batches, summary) {
    const last = batches[batches.length - 1];
    const numbers = last ? unitNumbers(last.first_number, Number(last.count) + 1) : [];

    return numbers.length > 0 ? numbers[numbers.length - 1] : (summary?.[kind]?.next ?? KINDS[kind].fallback);
}

/**
 * A floor or block row numbers its units from its prefix; a simple batch
 * keeps the first number typed in.
 */
const numbered = (mode, batch) => (mode === 'simple' ? batch : withFirstNumber(batch));

/**
 * A new row after `batches`. The fields the form no longer asks for get
 * their usual values: the default room type, one bathroom, and no rent,
 * gender, shop type or furnishing.
 */
function newBatch(kind, mode, batches, roomTypes, summary, start) {
    const place = mode === 'simple' ? '' : nextPlace(mode, batches, start);
    const batch = {
        count: '',
        prefix: defaultPrefix(mode, place),
        first_number: mode === 'simple' ? nextFirstNumber(kind, batches, summary) : '',
        floor_number: mode === 'floor' ? place : '',
        block: mode === 'block' ? place : '',
        area_sqm: '',
        monthly_rent: '',
    };

    if (kind === 'rooms') {
        return numbered(mode, { ...batch, room_type_id: defaultRoomTypeId(roomTypes), capacity: '4', gender_policy: null });
    }

    if (kind === 'shops') {
        return numbered(mode, { ...batch, shop_type: null });
    }

    return numbered(mode, { ...batch, bedrooms: '1', bathrooms: '1', furnishing_status: null });
}

/**
 * The rows moved to another way of adding. Simple batches keep their
 * numbers and lose their floor or block. Floor and block rows are numbered
 * afresh (1, 2, 3 or A, B, C), and a prefix still at its default (or coming
 * from a simple batch, which has none) follows the new floor or block.
 */
function relabel(batches, from, to, start) {
    if (to === 'simple') {
        return batches.map((batch) => ({ ...batch, floor_number: '', block: '' }));
    }

    return batches.reduce((rows, batch) => {
        const place = nextPlace(to, rows, start);
        const isDefault = from === 'simple' || batch.prefix === defaultPrefix(from, batch[MODES[from].field]);
        const prefix = isDefault ? defaultPrefix(to, place) : batch.prefix;

        return [...rows, withFirstNumber({ ...batch, prefix, floor_number: to === 'floor' ? place : '', block: to === 'block' ? place : '' })];
    }, []);
}

/**
 * The fields of a row in order: the floor or block, how many, the prefix
 * (the first number for a simple batch), the kind's own fields, then the
 * area.
 */
function rowFields(kind, mode, t) {
    const place = () => ({
        field: MODES[mode].field,
        label: t(`propertyForm.units.${mode}`),
        input: mode === 'floor' ? { type: 'number', inputMode: 'numeric', min: -5, max: 200 } : { maxLength: 50 },
    });
    const numbering =
        mode === 'simple'
            ? { field: 'first_number', label: t(`propertyForm.units.firstNumber.${kind}`), input: { maxLength: 25, autoCapitalize: 'characters' } }
            : { field: 'prefix', label: t(`propertyForm.units.prefix.${kind}`), errorField: 'first_number', input: { maxLength: 20, autoCapitalize: 'characters' } };

    return [
        ...(mode === 'simple' ? [] : [place()]),
        { field: 'count', label: t(`propertyForm.units.counts.${kind}`), input: { type: 'number', inputMode: 'numeric', min: 0, placeholder: '0' } },
        numbering,
        ...EXTRA_FIELDS[kind].map(({ field, label, min, max }) => ({ field, label: t(`propertyForm.units.${label}`), input: { type: 'number', inputMode: 'numeric', min, max } })),
        {
            field: 'area_sqm',
            label: t('propertyForm.units.area'),
            input: { type: 'number', inputMode: 'decimal', min: 0, step: '0.01', placeholder: t('propertyForm.optional') },
        },
    ];
}

/**
 * One floor or block on one line. Below that width the fields wrap two to a
 * line with their own labels. Errors for fields the row does not show (such
 * as a missing room type) are listed under it.
 */
function BatchRow({ kind, batch, index, fields, onChange, onRemove, removeLabel, errors, remaining }) {
    const { t, formatNumber } = useTranslation();
    const errorKey = `units.${kind}.${index}.`;
    const numbers = unitNumbers(batch.first_number, batch.count);
    const maxCount = remaining === null ? MAX_BATCH_SIZE : Math.min(Math.max(numbers.length + remaining, 1), MAX_BATCH_SIZE);
    const shown = new Set(fields.map(({ field, errorField }) => errorField ?? field));
    const otherErrors = Object.entries(errors)
        .filter(([key]) => key.startsWith(errorKey) && !shown.has(key.slice(errorKey.length)))
        .map(([, message]) => message);

    return (
        <section className="flex flex-col gap-2 rounded-xl p-3 ring-1 ring-foreground/[0.08] motion-safe:animate-enter">
            <div className={cn('grid grid-cols-2 items-start gap-3', ROW_COLUMNS[fields.length])}>
                <span className="hidden size-9 items-center justify-center rounded-lg bg-linear-to-br from-brand-cyan to-brand-navy text-xs font-bold text-white @2xl:flex">
                    {formatNumber(index + 1)}
                </span>

                {fields.map(({ field, label, errorField, input }) => {
                    const id = `units-${kind}-${index}-${field}`;
                    const error = errors[`${errorKey}${errorField ?? field}`];

                    return (
                        <Field key={field} data-invalid={error ? true : undefined} className="gap-1.5">
                            <FieldLabel htmlFor={id} className="@2xl:sr-only">
                                {label}
                            </FieldLabel>
                            <Input
                                id={id}
                                value={batch[field] ?? ''}
                                onChange={(event) => onChange(field, event.target.value)}
                                aria-invalid={Boolean(error)}
                                {...input}
                                {...(field === 'count' && { max: maxCount })}
                            />
                            <FieldError>{error}</FieldError>
                        </Field>
                    );
                })}

                <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={removeLabel}
                    className={cn(
                        'self-end justify-self-end text-muted-foreground hover:text-destructive @2xl:mt-0.5 @2xl:self-start',
                        fields.length % 2 === 0 && 'col-span-2 @2xl:col-span-1',
                    )}
                    onClick={onRemove}
                >
                    <Trash2Icon />
                </Button>
            </div>

            {(numbers.length > 0 || otherErrors.length > 0) && (
                <div className="flex flex-col gap-0.5 text-[0.8125rem] @2xl:ps-12">
                    {numbers.length > 0 && (
                        <span className="text-muted-foreground">
                            {t('propertyForm.units.preview', { count: numbers.length, first: numbers[0], last: numbers[numbers.length - 1] })}
                            {kind === 'rooms' && Number(batch.capacity) > 0 && <> · {t('common.sleeps', { count: numbers.length * Number(batch.capacity) })}</>}
                        </span>
                    )}
                    {otherErrors.map((message) => (
                        <span key={message} role="alert" className="text-destructive">
                            {message}
                        </span>
                    ))}
                </div>
            )}
        </section>
    );
}

/**
 * The way rows were being added, read back from the rows (or, with no rows
 * yet, the property's saved units): blocks, floors, or simple batches when
 * they have neither. Simple is the default otherwise.
 */
function modeOf(batches) {
    if (batches.some((batch) => batch.block)) {
        return 'block';
    }

    return batches.some((batch) => ![null, undefined, ''].includes(batch.floor_number)) ? 'floor' : 'simple';
}

/**
 * Rooms, shops and apartments to create with the property, added one of
 * three ways. By floor or by block, typing how many floors (or blocks)
 * opens that many rows, each with how many units it has, the prefix they are
 * numbered from, how many people a room sleeps (bedrooms for an apartment)
 * and the area. The floors and blocks belong to the building, so rooms,
 * shops and apartments share them: row 2 is the same floor on every tab,
 * and a floor with no shops just leaves the shop count empty. Simple adds
 * each kind's batches of alike units numbered up from a first number, such
 * as 180 rooms from 101, and asks how many floors the building has
 * (`floors`), which the floor and block rows already show. `remaining` is
 * how many more units fit, or null when the property has no number of
 * units.
 *
 * When editing, `saved` holds the property's units and `summary` how many
 * of each it has and the next free number. The saved units are shown above
 * the new rows, the same way (see SavedUnits), with their changes in
 * `edits` and the ids of those to remove in `removed`; every saved floor or
 * block is shown on every tab, so a shop can be added on a floor that so
 * far only has rooms. New floor and block rows then start above the
 * highest saved floor or after the last block.
 *
 * Rows taken away by lowering the count are kept aside, so raising it again
 * brings them back as they were.
 */
export default function UnitBatches({
    units,
    onChange,
    errors,
    roomTypes,
    summary = null,
    saved = null,
    edits,
    removed,
    onEditsChange,
    onRemovedChange,
    remaining = null,
    floors,
    onFloorsChange,
}) {
    const { t, formatNumber } = useTranslation();
    const [kind, setKind] = useState('rooms');
    const [mode, setMode] = useState(() => {
        const rows = Object.values(units).flat();

        return modeOf(rows.length > 0 ? rows : Object.values(saved ?? {}).flat());
    });
    const [typedRows, setTypedRows] = useState(undefined);
    const setAside = useRef(emptyUnits());

    const batches = units[kind];
    const isEditing = saved !== null;
    const savedUnits = saved?.[kind] ?? [];
    const places = savedPlaces(saved, mode);
    const start = isEditing ? firstPlaces(Object.values(saved).flat()) : NO_SAVED_PLACES;
    const fields = rowFields(kind, mode, t);
    const Icon = KINDS[kind].icon;
    const ModeIcon = MODES[mode].icon;
    const isFull = remaining !== null && remaining <= 0;
    const rowCount = typedRows ?? (batches.length > 0 ? String(batches.length) : '');
    const isAddingMore = savedUnits.length > 0 || places.length > 0;
    const isShared = mode !== 'simple';

    const setBatches = (next) => onChange({ ...units, [kind]: next });

    // Each kind's rows changed by `change` (simple batches are the shown kind's alone).
    const changeRows = (change) => onChange(Object.fromEntries(KIND_KEYS.map((key) => [key, isShared || key === kind ? change(units[key], key) : units[key]])));

    const updateBatch = (index, field, value) => {
        if (mode === 'simple') {
            setBatches(batches.map((batch, position) => (position === index ? { ...batch, [field]: value } : batch)));

            return;
        }

        // A row's floor or block is the same floor or block on every tab.
        const isPlace = field === MODES[mode].field;
        const update = (batch) => {
            const followsPlace = isPlace && batch.prefix === defaultPrefix(mode, batch[field]);

            return withFirstNumber({ ...batch, [field]: value, ...(followsPlace && { prefix: defaultPrefix(mode, value) }) });
        };

        onChange(
            Object.fromEntries(
                KIND_KEYS.map((key) => [key, isPlace || key === kind ? units[key].map((batch, position) => (position === index ? update(batch) : batch)) : units[key]]),
            ),
        );
    };

    const resize = (total) => {
        const kept = setAside.current;

        if (total === batches.length) {
            return;
        }

        changeRows((rows, key) => {
            if (total < rows.length) {
                kept[key] = [...rows.slice(total), ...kept[key]];

                return rows.slice(0, total);
            }

            let next = [...rows, ...kept[key].splice(0, total - rows.length)];

            while (next.length < total) {
                next = [...next, newBatch(key, mode, next, roomTypes, summary, start)];
            }

            return next;
        });
    };

    const addBatch = () => setBatches([...batches, newBatch(kind, mode, batches, roomTypes, summary, start)]);

    const removeBatch = (index) => changeRows((rows) => rows.filter((_, position) => position !== index));

    const changeRowCount = (value) => {
        setTypedRows(value);

        const total = Number(value);

        if (value.trim() !== '' && Number.isInteger(total) && total >= 0) {
            resize(Math.min(total, MAX_ROWS));
        }
    };

    // Floor and block rows line up across the tabs, so a kind with fewer
    // rows gets empty ones; going to simple drops the empty ones.
    const changeMode = (next) => {
        if (!next || next === mode) {
            return;
        }

        const relabelled = Object.fromEntries(KIND_KEYS.map((key) => [key, relabel(next === 'simple' ? units[key].filter(hasCount) : units[key], mode, next, start)]));
        const length = next === 'simple' ? 0 : Math.max(...Object.values(relabelled).map((rows) => rows.length));

        KIND_KEYS.forEach((key) => {
            while (relabelled[key].length < length) {
                relabelled[key] = [...relabelled[key], newBatch(key, next, relabelled[key], roomTypes, summary, start)];
            }
        });

        setAside.current = emptyUnits();
        setTypedRows(undefined);
        setMode(next);
        onChange(relabelled);
    };

    // Numbers new single units must skip: those the new rows will create.
    const rowNumbers = isEditing ? batches.flatMap((batch) => unitNumbers(batch.first_number, batch.count).map((number) => number.toLowerCase())) : [];

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <ToggleGroup
                    aria-label={t('propertyForm.units.title')}
                    variant="outline"
                    spacing={0}
                    value={[kind]}
                    onValueChange={([value]) => value && setKind(value)}
                    className="w-full sm:w-fit"
                >
                    {Object.entries(KINDS).map(([key, { icon: KindIcon }]) => {
                        const newOnTheirOwn = isEditing ? Object.keys(edits[key]).filter(isNewUnit).length : 0;
                        const count = unitCount(units[key]) + newOnTheirOwn;
                        const kept = isEditing ? saved[key].length - removed[key].length : 0;
                        const hasErrors = Object.keys(errors).some((field) => [`units.${key}.`, `unit_edits.${key}.`, `removed_units.${key}`].some((prefix) => field.startsWith(prefix)));

                        return (
                            <ToggleGroupItem key={key} value={key} className="flex-1 gap-2 px-4 aria-pressed:bg-primary aria-pressed:text-primary-foreground sm:flex-none">
                                <KindIcon data-icon="inline-start" />
                                {t(`propertyForm.units.kinds.${key}`)}
                                {kept > 0 && <span className="text-xs font-medium tabular-nums opacity-65">{formatNumber(kept)}</span>}
                                {count > 0 && (
                                    <span className="rounded-full bg-gold px-1.5 text-[0.6875rem] leading-4 font-bold text-brand-navy tabular-nums">
                                        +{formatNumber(count)}
                                    </span>
                                )}
                                {hasErrors && <span aria-hidden="true" className="size-2 rounded-full bg-destructive" />}
                            </ToggleGroupItem>
                        );
                    })}
                </ToggleGroup>

                <ToggleGroup
                    aria-label={t('propertyForm.units.addBy')}
                    variant="outline"
                    spacing={0}
                    value={[mode]}
                    onValueChange={([value]) => changeMode(value)}
                    className="w-full sm:w-fit"
                >
                    {Object.entries(MODES).map(([key, { icon: KeyIcon }]) => (
                        <ToggleGroupItem
                            key={key}
                            value={key}
                            className="flex-1 gap-2 px-4 aria-pressed:bg-brand-cyan/12 aria-pressed:font-semibold aria-pressed:text-brand-ink sm:flex-none"
                        >
                            <KeyIcon data-icon="inline-start" />
                            {t(`propertyForm.units.modes.${key}`)}
                        </ToggleGroupItem>
                    ))}
                </ToggleGroup>
            </div>

            {isEditing && (
                <SavedUnits
                    kind={kind}
                    mode={mode}
                    saved={savedUnits}
                    places={places}
                    edits={edits[kind]}
                    removed={removed[kind]}
                    onEditsChange={(next) => onEditsChange({ ...edits, [kind]: next })}
                    onRemovedChange={(next) => onRemovedChange({ ...removed, [kind]: next })}
                    errors={errors}
                    roomTypes={roomTypes}
                    taken={rowNumbers}
                    fallbackNumber={summary?.[kind]?.next ?? KINDS[kind].fallback}
                    canAdd={!isFull}
                />
            )}

            {isAddingMore && (
                <div className="flex items-center gap-3 pt-1">
                    <h3 className="shrink-0 text-sm font-bold">{t(`propertyForm.units.addMore.${kind}`)}</h3>
                    <span aria-hidden="true" className="h-px flex-1 bg-border" />
                </div>
            )}

            {mode === 'simple' && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-brand-cyan/[0.06] p-3 ring-1 ring-brand-cyan/20">
                    <div className="flex items-center gap-3">
                        <Label htmlFor="total_floors" className="gap-2 text-sm font-semibold">
                            <LayersIcon className="size-4 text-brand-ink" />
                            {t('propertyForm.size.floors')}
                        </Label>
                        <Input
                            id="total_floors"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={200}
                            placeholder="0"
                            value={floors}
                            onChange={(event) => onFloorsChange(event.target.value)}
                            aria-invalid={Boolean(errors.total_floors)}
                            className="w-24"
                        />
                    </div>
                    <span className={cn('text-[0.8125rem]', errors.total_floors ? 'text-destructive' : 'text-muted-foreground')}>
                        {errors.total_floors ?? t('propertyForm.units.floorsHint')}
                    </span>
                </div>
            )}

            {mode !== 'simple' && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-brand-cyan/[0.06] p-3 ring-1 ring-brand-cyan/20">
                    <div className="flex items-center gap-3">
                        <Label htmlFor={`units-${kind}-rows`} className="gap-2 text-sm font-semibold">
                            <ModeIcon className="size-4 text-brand-ink" />
                            {t(`propertyForm.units.${isAddingMore ? 'howManyNew' : 'howMany'}.${mode}`)}
                        </Label>
                        <Input
                            id={`units-${kind}-rows`}
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={MAX_ROWS}
                            placeholder="0"
                            value={rowCount}
                            onChange={(event) => changeRowCount(event.target.value)}
                            onBlur={() => setTypedRows(undefined)}
                            className="w-24"
                        />
                    </div>
                    <span className="text-[0.8125rem] text-muted-foreground">{isFull ? t('propertyForm.size.full') : t(`propertyForm.units.howManyHint.${mode}`)}</span>
                </div>
            )}

            {batches.length === 0 ? (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-8 text-center">
                    <span className="flex size-11 items-center justify-center rounded-xl bg-brand-cyan/10 text-brand-ink">
                        <Icon className="size-5" />
                    </span>
                    <div className="flex flex-col gap-1">
                        <p className="text-sm font-semibold">{t(`propertyForm.units.empty.${kind}`)}</p>
                        <p className="text-[0.8125rem] text-muted-foreground">{t(`propertyForm.units.emptyHint.${mode}`)}</p>
                    </div>
                    {mode === 'simple' && (
                        <Button type="button" variant="outline" disabled={isFull} onClick={addBatch}>
                            <PlusIcon data-icon="inline-start" />
                            {t('propertyForm.units.addBatch')}
                        </Button>
                    )}
                </div>
            ) : (
                <div className="@container flex flex-col gap-2">
                    <div aria-hidden="true" className={cn('hidden gap-3 px-3 text-xs font-semibold text-muted-foreground @2xl:grid', ROW_COLUMNS[fields.length])}>
                        <span className="text-center">#</span>
                        {fields.map(({ field, label }) => (
                            <span key={field}>{label}</span>
                        ))}
                        <span />
                    </div>

                    {batches.map((batch, index) => (
                        <BatchRow
                            key={index}
                            kind={kind}
                            batch={batch}
                            index={index}
                            fields={fields}
                            onChange={(field, value) => updateBatch(index, field, value)}
                            onRemove={() => removeBatch(index)}
                            removeLabel={t(`propertyForm.units.remove.${mode}`)}
                            errors={errors}
                            remaining={remaining}
                        />
                    ))}

                    {mode === 'simple' && (
                        <div className="flex flex-wrap items-center gap-3 pt-1">
                            <Button type="button" variant="outline" disabled={isFull} onClick={addBatch}>
                                <PlusIcon data-icon="inline-start" />
                                {t('propertyForm.units.addBatch')}
                            </Button>
                            <span className="text-[0.8125rem] text-muted-foreground">{isFull ? t('propertyForm.size.full') : t('propertyForm.units.addBatchHint')}</span>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
