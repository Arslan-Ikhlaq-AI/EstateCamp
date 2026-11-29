import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { defaultRoomTypeId } from '@/Pages/Rooms/Partials/roomOptions';
import {
    BedDoubleIcon,
    BlocksIcon,
    ChevronLeftIcon,
    ChevronRightIcon,
    DoorOpenIcon,
    HouseIcon,
    LayersIcon,
    ListOrderedIcon,
    LockIcon,
    PlusIcon,
    RulerIcon,
    StoreIcon,
    Trash2Icon,
    Undo2Icon,
    UsersIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { blockIndex, compareUnitNumbers, defaultPrefix, firstNumber, nextFreeNumber } from '@/lib/unitNumbering';

/**
 * How many boxes a floor or block shows at a time.
 */
const PAGE_SIZE = 10;

const KIND_ICONS = { rooms: DoorOpenIcon, shops: StoreIcon, apartments: HouseIcon };

const MODE_ICONS = { floor: LayersIcon, block: BlocksIcon, simple: ListOrderedIcon };

/**
 * What a box changes besides the number: how many a room sleeps, an
 * apartment's bedrooms, and the area.
 */
const SIZE_FIELDS = {
    rooms: [{ field: 'capacity', label: 'people', icon: UsersIcon, min: 1, max: 100 }, { field: 'area_sqm', label: 'area', icon: RulerIcon }],
    shops: [{ field: 'area_sqm', label: 'area', icon: RulerIcon }],
    apartments: [{ field: 'bedrooms', label: 'bedrooms', icon: BedDoubleIcon, min: 0, max: 20 }, { field: 'area_sqm', label: 'area', icon: RulerIcon }],
};

const editableFields = (kind) => ['number', ...SIZE_FIELDS[kind].map(({ field }) => field)];

export const emptyUnitEdits = () => ({ rooms: {}, shops: {}, apartments: {} });

export const emptyRemovedUnits = () => ({ rooms: [], shops: [], apartments: [] });

/**
 * Units added on their own are keyed new1, new2, …; edits of saved units
 * are keyed by the unit's id.
 */
export const isNewUnit = (key) => /^new\d+$/.test(key);

export const newUnitCount = (edits) => Object.values(edits).reduce((sum, kindEdits) => sum + Object.keys(kindEdits).filter(isNewUnit).length, 0);

export const removedUnitCount = (removed) => Object.values(removed).reduce((sum, ids) => sum + ids.length, 0);

/**
 * The edits to send. A unit being removed needs none.
 */
export const unitEditsPayload = (edits, removed) =>
    Object.fromEntries(
        Object.entries(edits).map(([kind, kindEdits]) => [kind, Object.fromEntries(Object.entries(kindEdits).filter(([, edit]) => !removed[kind].includes(edit.id)))]),
    );

/**
 * A kind's units as the boxes show them: each saved unit with its edit laid
 * over it, then the units added on their own. `state` is saved, changed,
 * new or removed.
 */
export function unitBoxes(saved, edits, removed) {
    const removedIds = new Set(removed);

    return [
        ...saved.map((unit) => {
            const edit = edits[unit.id];

            return { ...unit, ...edit, key: String(unit.id), saved: unit, state: removedIds.has(unit.id) ? 'removed' : edit ? 'changed' : 'saved' };
        }),
        ...Object.entries(edits)
            .filter(([key]) => isNewUnit(key))
            .map(([key, edit]) => ({ ...edit, key, saved: null, state: 'new' })),
    ];
}

const placeOf = (box, mode) => {
    if (mode === 'simple') {
        return '';
    }

    const value = box[mode === 'floor' ? 'floor_number' : 'block'];

    return value === null || value === undefined ? '' : String(value).trim();
};

/**
 * Floors from the lowest up and blocks A, B, … AA, with units that have no
 * floor or block last.
 */
function comparePlaces(mode, a, b) {
    if (a === '' || b === '') {
        return (a === '') - (b === '');
    }

    if (mode === 'floor') {
        return Number(a) - Number(b);
    }

    const [first, second] = [blockIndex(a), blockIndex(b)];

    return first !== null && second !== null ? first - second : compareUnitNumbers(a, b);
}

/**
 * The boxes split by floor or block, or all together for simple. Every
 * floor or block in `places` gets a group, with no boxes when none of this
 * kind are there yet; its `template` holds the floor and block a unit added
 * there gets.
 */
function groupBoxes(boxes, mode, places) {
    const groups = new Map(places.map(({ place, ...template }) => [place, { boxes: [], template }]));

    boxes.forEach((box) => {
        const place = placeOf(box, mode);
        const group = groups.get(place) ?? { boxes: [], template: null };

        groups.set(place, { ...group, boxes: [...group.boxes, box] });
    });

    return [...groups.entries()].sort(([a], [b]) => comparePlaces(mode, a, b)).map(([place, group]) => ({ place, ...group }));
}

/**
 * The first number for this kind on a floor or block that has none of it
 * yet: from the place's own prefix (401 on floor 4, B-01 in block B) when
 * the kind's other floors or blocks are numbered that way, or it has none
 * anywhere; otherwise null, so the number follows the kind's highest.
 */
function placeFirstNumber(mode, place, groups) {
    const prefix = defaultPrefix(mode, place);
    const isPrefixed = groups
        .filter((group) => group.place !== '' && group.boxes.length > 0)
        .every((group) => String(group.boxes[0].number ?? '').toUpperCase().startsWith(defaultPrefix(mode, group.place).toUpperCase()));

    return isPrefixed && prefix !== '' ? firstNumber(prefix, 0) : null;
}

function groupTitle(mode, place, kind, t) {
    if (mode === 'simple') {
        return t(`propertyForm.units.saved.all.${kind}`);
    }

    if (place === '') {
        return t(`propertyForm.units.saved.none.${mode}`);
    }

    if (mode === 'block') {
        return t('propertyForm.units.saved.block', { name: place });
    }

    const floor = Number(place);

    if (floor === 0) {
        return t('propertyForm.units.saved.ground');
    }

    return floor < 0 ? t('propertyForm.units.saved.basement', { name: -floor }) : t('propertyForm.units.saved.floor', { name: floor });
}

const errorsOf = (errors, prefix) => [...new Set(Object.entries(errors).filter(([key]) => key.startsWith(prefix)).map(([, message]) => message))];

/**
 * A small labelled number field inside a box.
 */
function BoxField({ id, label, icon: Icon, value, onChange, disabled, invalid, input }) {
    return (
        <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor={id} className="flex items-center gap-1 truncate text-[0.6875rem] font-semibold text-muted-foreground">
                <Icon className="size-3 shrink-0" />
                {label}
            </label>
            <Input
                id={id}
                type="number"
                value={value ?? ''}
                onChange={(event) => onChange(event.target.value)}
                disabled={disabled}
                aria-invalid={invalid}
                className="h-8 px-2 text-sm tabular-nums"
                {...input}
            />
        </div>
    );
}

/**
 * One unit as a box: its number, how many it sleeps (bedrooms for an
 * apartment) and its area, all editable in place. A unit other records
 * point at shows a lock instead of the remove button; a unit being removed
 * can be brought back until the form is saved.
 */
function UnitBox({ kind, box, errors, onChange, onRemove, onUndo, autoFocus }) {
    const { t } = useTranslation();
    const KindIcon = KIND_ICONS[kind];
    const isRemoved = box.state === 'removed';
    const errorKey = `unit_edits.${kind}.${box.key}.`;
    const messages = errorsOf(errors, errorKey);
    const id = (field) => `units-${kind}-saved-${box.key}-${field}`;
    const tags = {
        new: 'bg-gold text-brand-navy',
        changed: 'bg-brand-cyan/15 text-brand-ink',
        removed: 'bg-destructive/10 text-destructive',
    };

    return (
        <div
            className={cn(
                'flex w-40 shrink-0 snap-start flex-col gap-2 rounded-xl bg-surface p-2.5 shadow-xs ring-1 ring-foreground/[0.08] transition-colors',
                box.state === 'changed' && 'bg-brand-cyan/[0.04] ring-brand-cyan/45',
                box.state === 'new' && 'bg-gold/[0.06] ring-gold/60',
                isRemoved && 'bg-destructive/[0.04] ring-destructive/25',
                messages.length > 0 && 'ring-destructive/70',
            )}
        >
            <div className="flex h-6 items-center justify-between gap-1">
                {box.state === 'saved' ? (
                    <KindIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                ) : (
                    <span className={cn('rounded-full px-2 text-[0.6875rem] leading-5 font-bold', tags[box.state])}>{t(`propertyForm.units.saved.states.${box.state}`)}</span>
                )}

                {isRemoved ? (
                    <Button type="button" variant="ghost" size="icon-xs" aria-label={t('propertyForm.units.saved.undo', { number: box.number })} onClick={onUndo}>
                        <Undo2Icon />
                    </Button>
                ) : box.locked ? (
                    <span title={t('propertyForm.units.saved.locked')} className="flex size-6 items-center justify-center text-muted-foreground">
                        <LockIcon className="size-3.5" aria-hidden="true" />
                        <span className="sr-only">{t('propertyForm.units.saved.locked')}</span>
                    </span>
                ) : (
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={t('propertyForm.units.saved.remove', { number: box.number })}
                        className="text-muted-foreground hover:text-destructive"
                        onClick={onRemove}
                    >
                        <Trash2Icon />
                    </Button>
                )}
            </div>

            <label htmlFor={id('number')} className="sr-only">
                {t(`propertyForm.units.saved.number.${kind}`)}
            </label>
            <Input
                id={id('number')}
                value={box.number ?? ''}
                onChange={(event) => onChange('number', event.target.value)}
                disabled={isRemoved}
                maxLength={25}
                autoCapitalize="characters"
                autoFocus={autoFocus}
                aria-invalid={Boolean(errors[`${errorKey}number`])}
                className={cn('h-9 text-center font-mono text-base font-bold', isRemoved && 'line-through')}
            />

            <div className={cn('grid gap-1.5', SIZE_FIELDS[kind].length > 1 && 'grid-cols-2')}>
                {SIZE_FIELDS[kind].map(({ field, label, icon, min, max }) => (
                    <BoxField
                        key={field}
                        id={id(field)}
                        label={t(`propertyForm.units.saved.${label}`)}
                        icon={icon}
                        value={box[field]}
                        onChange={(value) => onChange(field, value)}
                        disabled={isRemoved}
                        invalid={Boolean(errors[`${errorKey}${field}`])}
                        input={
                            field === 'area_sqm'
                                ? { inputMode: 'decimal', min: 0, step: '0.01', placeholder: '—' }
                                : { inputMode: 'numeric', min: field === 'capacity' ? Math.max(min, box.staying ?? 0) : min, max }
                        }
                    />
                ))}
            </div>

            {isRemoved && <p className="text-[0.75rem] font-medium text-destructive">{t('propertyForm.units.saved.removing')}</p>}
            {messages.map((message) => (
                <p key={message} role="alert" className="text-[0.75rem] leading-snug text-destructive">
                    {message}
                </p>
            ))}
        </div>
    );
}

/**
 * One floor or block (or every unit, for simple): its boxes in a strip
 * that scrolls sideways, ten at a time, ending with a box that adds a unit
 * here.
 */
function UnitGroup({ kind, mode, group, page, onPage, errors, onChange, onRemove, onUndo, onAdd, canAdd, focusKey }) {
    const { t, formatNumber } = useTranslation();
    const ModeIcon = MODE_ICONS[mode];
    const live = group.boxes.filter((box) => box.state !== 'removed');
    const pageCount = Math.max(1, Math.ceil(group.boxes.length / PAGE_SIZE));
    const current = Math.min(page, pageCount - 1);
    const shown = group.boxes.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
    const sleeps = kind === 'rooms' ? live.reduce((sum, box) => sum + (Number(box.capacity) || 0), 0) : 0;
    const hasErrors = group.boxes.some((box) => errorsOf(errors, `unit_edits.${kind}.${box.key}.`).length > 0);

    return (
        <section className="flex flex-col gap-3 rounded-xl p-3 ring-1 ring-foreground/[0.08]">
            <header className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-cyan/10 text-brand-ink">
                        <ModeIcon className="size-4" />
                    </span>
                    <div className="flex min-w-0 flex-col">
                        <h4 className="flex items-center gap-2 text-sm font-bold">
                            {groupTitle(mode, group.place, kind, t)}
                            {hasErrors && <span aria-hidden="true" className="size-2 rounded-full bg-destructive" />}
                        </h4>
                        <span className="text-[0.8125rem] text-muted-foreground">
                            {live.length > 0 ? t(`propertyForm.units.saved.count.${kind}`, { count: live.length }) : t(`propertyForm.units.saved.emptyPlace.${kind}`)}
                            {sleeps > 0 && <> · {t('common.sleeps', { count: sleeps })}</>}
                        </span>
                    </div>
                </div>

                {pageCount > 1 && (
                    <div className="flex items-center gap-1">
                        <Button
                            type="button"
                            variant="outline"
                            size="icon-sm"
                            aria-label={t('propertyForm.units.saved.previous')}
                            disabled={current === 0}
                            onClick={() => onPage(current - 1)}
                        >
                            <ChevronLeftIcon className="rtl:rotate-180" />
                        </Button>
                        <span className="min-w-24 text-center text-[0.8125rem] text-muted-foreground tabular-nums">
                            {t('propertyForm.units.saved.range', {
                                first: formatNumber(current * PAGE_SIZE + 1),
                                last: formatNumber(current * PAGE_SIZE + shown.length),
                                total: formatNumber(group.boxes.length),
                            })}
                        </span>
                        <Button
                            type="button"
                            variant="outline"
                            size="icon-sm"
                            aria-label={t('propertyForm.units.saved.next')}
                            disabled={current === pageCount - 1}
                            onClick={() => onPage(current + 1)}
                        >
                            <ChevronRightIcon className="rtl:rotate-180" />
                        </Button>
                    </div>
                )}
            </header>

            <div className="-m-1 flex snap-x gap-2 overflow-x-auto p-1 pb-2 [scrollbar-width:thin]">
                {shown.map((box) => (
                    <UnitBox
                        key={box.key}
                        kind={kind}
                        box={box}
                        errors={errors}
                        onChange={(field, value) => onChange(box, field, value)}
                        onRemove={() => onRemove(box)}
                        onUndo={() => onUndo(box)}
                        autoFocus={box.key === focusKey}
                    />
                ))}

                <button
                    type="button"
                    disabled={!canAdd}
                    onClick={() => onAdd(group)}
                    className="flex min-h-36 w-40 shrink-0 snap-start flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-brand-cyan/45 text-sm font-semibold text-brand-ink transition-colors outline-none hover:bg-brand-cyan/[0.06] focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
                >
                    <span className="flex size-9 items-center justify-center rounded-full bg-brand-cyan/10">
                        <PlusIcon className="size-4" />
                    </span>
                    {t(`propertyForm.units.saved.add.${kind}`)}
                </button>
            </div>
        </section>
    );
}

/**
 * The rooms, shops or apartments the property already has, on the edit
 * form. They are shown floor by floor, block by block or all together
 * (`mode`), each floor or block as a strip of boxes ten at a time. A box's
 * number, people (bedrooms) and area can be changed in place, a unit can be
 * removed, and a box at the end of each strip adds one more unit there,
 * numbered after the last and like it. Nothing is saved until the form is.
 *
 * `places` lists the floors or blocks of all the property's units, so each
 * one shows here even with none of this kind on it, ready to add one.
 *
 * `edits` holds the kind's changed and added units, keyed as the server
 * expects; `removed` the ids of units to remove. `taken` lists the numbers
 * the new rows below already use, so an added unit skips them. `canAdd` is
 * false once the property holds all the units it can.
 */
export default function SavedUnits({ kind, mode, saved, places = [], edits, removed, onEditsChange, onRemovedChange, errors, roomTypes, taken, fallbackNumber, canAdd }) {
    const { t, formatNumber } = useTranslation();
    const [pages, setPages] = useState({});
    const [focusKey, setFocusKey] = useState(null);
    const added = useRef(0);

    const boxes = unitBoxes(saved, edits, removed);
    const groups = groupBoxes(boxes, mode, mode === 'simple' ? [] : places);
    const pageKey = (group) => `${kind}:${mode}:${group.place}`;
    const counts = ['new', 'changed', 'removed'].map((state) => [state, boxes.filter((box) => box.state === state).length]).filter(([, count]) => count > 0);
    const removalErrors = errorsOf(errors, `removed_units.${kind}`);

    // After a rejected save, show the page holding each floor's first problem.
    useEffect(() => {
        const prefix = `unit_edits.${kind}.`;
        const failing = new Set(
            Object.keys(errors)
                .filter((key) => key.startsWith(prefix))
                .map((key) => key.slice(prefix.length).split('.')[0]),
        );

        if (failing.size === 0) {
            return;
        }

        setPages((current) => {
            const next = { ...current };

            groups.forEach((group) => {
                const index = group.boxes.findIndex((box) => failing.has(box.key));

                if (index >= 0) {
                    next[pageKey(group)] = Math.floor(index / PAGE_SIZE);
                }
            });

            return next;
        });
    }, [errors, kind, mode]);

    const change = (box, field, value) => {
        if (box.state === 'new') {
            onEditsChange({ ...edits, [box.key]: { ...edits[box.key], [field]: value } });

            return;
        }

        const fields = editableFields(kind);
        const edit = { id: box.id, ...Object.fromEntries(fields.map((name) => [name, box[name] ?? ''])), [field]: value };
        const isUnchanged = fields.every((name) => String(edit[name] ?? '') === String(box.saved[name] ?? ''));
        const { [box.key]: _previous, ...others } = edits;

        onEditsChange(isUnchanged ? others : { ...others, [box.key]: edit });
    };

    const remove = (box) => {
        if (box.state === 'new') {
            const { [box.key]: _removed, ...others } = edits;

            onEditsChange(others);

            return;
        }

        onRemovedChange([...removed, box.id]);
    };

    const undo = (box) => onRemovedChange(removed.filter((id) => id !== box.id));

    // A new unit follows the last one in its floor or block: the next free
    // number, on the same floor and in the same block, sleeping as many. The
    // first one on a floor or block takes the floor and block of the units
    // of other kinds there.
    const add = (group) => {
        const live = group.boxes.filter((box) => box.state !== 'removed');
        const last = live.at(-1) ?? group.boxes.at(-1);
        const place = last ?? group.template;
        const used = new Set([...boxes.filter((box) => box.state !== 'removed').map((box) => String(box.number ?? '').toLowerCase()), ...taken]);
        let key;

        do {
            added.current += 1;
            key = `new${added.current}`;
        } while (edits[key]);

        const unit = {
            number: nextFreeNumber(
                live.map((box) => String(box.number ?? '')),
                used,
                (live.length === 0 && mode !== 'simple' && placeFirstNumber(mode, group.place, groups)) || fallbackNumber,
            ),
            floor_number: place?.floor_number ?? null,
            block: place?.block ?? null,
            area_sqm: last?.area_sqm ?? '',
            ...(kind === 'rooms' && { capacity: String(last?.capacity || 4), room_type_id: last?.room_type_id ?? defaultRoomTypeId(roomTypes) }),
            ...(kind === 'apartments' && { bedrooms: String(last?.bedrooms ?? 1) }),
        };

        onEditsChange({ ...edits, [key]: unit });
        setPages((current) => ({ ...current, [pageKey(group)]: Math.floor(group.boxes.length / PAGE_SIZE) }));
        setFocusKey(key);
    };

    if (groups.length === 0) {
        return null;
    }

    return (
        <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
                <div className="flex flex-col gap-0.5">
                    <h3 className="text-sm font-bold">
                        {t(`propertyForm.units.saved.title.${kind}`)}
                        <span className="font-medium text-muted-foreground"> · {formatNumber(saved.length)}</span>
                    </h3>
                    <p className="text-[0.8125rem] text-muted-foreground">{t(saved.length > 0 ? 'propertyForm.units.saved.hint' : `propertyForm.units.saved.noneYet.${kind}`)}</p>
                </div>

                {counts.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[0.8125rem]">
                        <span className="text-muted-foreground">{t('propertyForm.units.saved.onSave')}</span>
                        {counts.map(([state, count]) => (
                            <span
                                key={state}
                                className={cn(
                                    'rounded-full px-2 leading-6 font-semibold tabular-nums',
                                    state === 'new' && 'bg-gold/20 text-brand-navy dark:text-gold',
                                    state === 'changed' && 'bg-brand-cyan/12 text-brand-ink',
                                    state === 'removed' && 'bg-destructive/10 text-destructive',
                                )}
                            >
                                {t(`propertyForm.units.saved.summary.${state}`, { count })}
                            </span>
                        ))}
                    </div>
                )}
            </div>

            {removalErrors.map((message) => (
                <p key={message} role="alert" className="rounded-lg bg-destructive/[0.06] px-3 py-2 text-[0.8125rem] text-destructive ring-1 ring-destructive/20">
                    {message}
                </p>
            ))}

            {groups.map((group) => (
                <UnitGroup
                    key={pageKey(group)}
                    kind={kind}
                    mode={mode}
                    group={group}
                    page={pages[pageKey(group)] ?? 0}
                    onPage={(page) => setPages((current) => ({ ...current, [pageKey(group)]: page }))}
                    errors={errors}
                    onChange={change}
                    onRemove={remove}
                    onUndo={undo}
                    onAdd={add}
                    canAdd={canAdd}
                    focusKey={focusKey}
                />
            ))}
        </div>
    );
}
