import { TextField } from '@/Components/FormFields';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useTranslation } from '@/hooks/use-translation';
import { blockIndex, blockName, defaultPrefix, firstNumber } from '@/lib/unitNumbering';
import { BlocksIcon, LayersIcon, ListOrderedIcon, PlusIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const MODE_ICONS = { floor: LayersIcon, block: BlocksIcon, simple: ListOrderedIcon };

/**
 * A placement change for a form whose number field has its own name, such
 * as `room_number`.
 */
export const placementFields = ({ number, ...place }, numberField) => ({ ...place, ...(number !== undefined && { [numberField]: number }) });

function floorTitle(floor, t) {
    if (floor === 0) {
        return t('propertyForm.units.saved.ground');
    }

    return floor < 0 ? t('propertyForm.units.saved.basement', { name: -floor }) : t('propertyForm.units.saved.floor', { name: floor });
}

const nextFloor = (layout) => (layout.floors.length > 0 ? Math.max(...layout.floors.map(({ floor }) => floor)) + 1 : 1);

function nextBlock(layout) {
    const indexes = layout.blocks.map(({ block }) => blockIndex(block)).filter((index) => index !== null);

    return blockName(indexes.length > 0 ? Math.max(...indexes) + 1 : 0);
}

/**
 * The first number on a floor or in a block with none of this kind yet:
 * from its own prefix (401 for floor 4, B-01 for block B) when the floors
 * or blocks that have some are numbered that way, or there are none of
 * this kind yet; otherwise the number after the property's highest.
 */
function newPlaceNumber(layout, mode, place) {
    const numbered = (mode === 'floor' ? layout.floors : layout.blocks).filter((item) => item.count > 0);
    const prefix = defaultPrefix(mode, place);
    const isPrefixed =
        numbered.length > 0
            ? numbered.every((item) => String(item.next).toUpperCase().startsWith(defaultPrefix(mode, item[mode]).toUpperCase()))
            : layout.count === 0;

    return isPrefixed && prefix !== '' ? firstNumber(prefix, 0) : layout.next;
}

/**
 * Where a room, shop or apartment goes in its property, asked the way the
 * property was set up. `layout` (from the server, for the chosen property)
 * says whether its units go by floor, by block or simply by number, and
 * lists its floors and blocks (shared by rooms, shops and apartments) with
 * how many of this kind each has and the next free number there. By floor
 * and by block, the floors or blocks are offered as chips with a "new"
 * chip; picking one fills in the next number there. By block also asks the
 * floor. The way can be changed if the guess is wrong.
 *
 * `values` holds `number`, `floor_number` and `block`; `onChange` gets the
 * fields that changed. The number follows the chosen floor or block until
 * it is typed over. With `autoFill` (a new unit, or one moved to another
 * property) the last floor or block is chosen on arrival; give the
 * component the property id as its key so this happens for each property.
 */
export default function UnitPlacement({ layout, values, onChange, errors, labels, numberId, numberPlaceholder, autoFill = false }) {
    const { t, formatNumber } = useTranslation();
    const [mode, setMode] = useState(layout?.mode ?? 'simple');
    const [isNewPlace, setIsNewPlace] = useState(false);
    const suggested = useRef(autoFill ? values.number : null);

    // The suggested number replaces the number only while nobody has typed over it.
    const place = (patch) => {
        const { number, ...rest } = patch;
        const follows = values.number === '' || values.number === suggested.current;

        if (number !== undefined && follows) {
            suggested.current = number;
        }

        onChange({ ...rest, ...(number !== undefined && follows && { number }) });
    };

    const chooseFloor = (floor) => {
        setIsNewPlace(false);
        place({ floor_number: floor.floor, block: floor.block ?? '', number: floor.next ?? newPlaceNumber(layout, 'floor', floor.floor) });
    };

    const chooseBlock = (block) => {
        setIsNewPlace(false);
        place({ block: block.block, floor_number: block.floor ?? '', number: block.next ?? newPlaceNumber(layout, 'block', block.block) });
    };

    const typeNewPlace = (value) => {
        const field = mode === 'floor' ? 'floor_number' : 'block';
        const existing = (mode === 'floor' ? layout.floors : layout.blocks).find((item) => String(item[mode]).toLowerCase() === String(value).trim().toLowerCase());

        place({ [field]: value, ...(mode === 'floor' && { block: existing?.block ?? '' }), number: existing?.next ?? newPlaceNumber(layout, mode, value) });
    };

    const chooseNewPlace = (placeMode = mode) => {
        setIsNewPlace(true);

        if (placeMode === 'floor') {
            const floor = nextFloor(layout);

            place({ floor_number: floor, block: '', number: newPlaceNumber(layout, 'floor', floor) });

            return;
        }

        const block = nextBlock(layout);

        place({ block, number: newPlaceNumber(layout, 'block', block) });
    };

    const applyMode = (next) => {
        setMode(next);

        if (next === 'simple') {
            setIsNewPlace(false);
            place({ floor_number: '', block: '', number: layout.next });

            return;
        }

        // The last floor or block with this kind on it, or else the
        // first one, so a property's first shop goes on its lowest floor.
        const places = next === 'floor' ? layout.floors : layout.blocks;
        const start = places.filter((item) => item.count > 0).at(-1) ?? places[0];

        if (!start) {
            chooseNewPlace(next);
        } else if (next === 'floor') {
            chooseFloor(start);
        } else {
            chooseBlock(start);
        }
    };

    // A new unit (or one moved here) starts where the property's last one is.
    useEffect(() => {
        if (autoFill && layout) {
            applyMode(layout.mode);
        }
    }, []);

    const numberField = (
        <TextField
            id={numberId}
            label={labels.number}
            value={values.number}
            onChange={(value) => onChange({ number: value })}
            error={errors.number}
            placeholder={numberPlaceholder}
            description={layout ? t('unitPlacement.numberHint') : t('unitPlacement.pickProperty')}
            autoCapitalize="characters"
            required
        />
    );

    if (!layout) {
        return <div className="grid gap-4 sm:grid-cols-3">{numberField}</div>;
    }

    const places = mode === 'floor' ? layout.floors : mode === 'block' ? layout.blocks : [];
    const placeValue = mode === 'floor' ? values.floor_number : values.block;
    const chosen = isNewPlace ? 'new' : places.find((item) => String(item[mode]) === String(placeValue ?? ''))?.[mode];
    const placeError = mode === 'floor' ? errors.floor_number : errors.block;

    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 rounded-xl bg-brand-cyan/[0.06] p-3 ring-1 ring-brand-cyan/20 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[0.8125rem] text-muted-foreground">
                    {layout.guessed ? t('unitPlacement.guessed', { mode: t(`propertyForm.units.modes.${layout.mode}`) }) : t('unitPlacement.choose')}
                </p>
                <ToggleGroup
                    aria-label={t('unitPlacement.layout')}
                    variant="outline"
                    spacing={0}
                    value={[mode]}
                    onValueChange={([value]) => value && value !== mode && applyMode(value)}
                    className="w-full shrink-0 bg-surface sm:w-fit"
                >
                    {Object.entries(MODE_ICONS).map(([key, Icon]) => (
                        <ToggleGroupItem
                            key={key}
                            value={key}
                            className="flex-1 gap-2 px-3 aria-pressed:bg-brand-cyan/12 aria-pressed:font-semibold aria-pressed:text-brand-ink sm:flex-none"
                        >
                            <Icon data-icon="inline-start" />
                            {t(`propertyForm.units.modes.${key}`)}
                        </ToggleGroupItem>
                    ))}
                </ToggleGroup>
            </div>

            {mode !== 'simple' && (
                <Field data-invalid={placeError && !isNewPlace ? true : undefined}>
                    <FieldLabel id="unit-place-label">{t(`unitPlacement.which.${mode}`)}</FieldLabel>
                    <ToggleGroup
                        aria-labelledby="unit-place-label"
                        variant="outline"
                        value={chosen === undefined ? [] : [String(chosen)]}
                        onValueChange={([value]) => {
                            if (value === 'new') {
                                chooseNewPlace();
                            } else if (value !== undefined) {
                                const item = places.find((candidate) => String(candidate[mode]) === value);

                                mode === 'floor' ? chooseFloor(item) : chooseBlock(item);
                            }
                        }}
                        className="w-full flex-wrap justify-start"
                    >
                        {places.map((item) => (
                            <ToggleGroupItem
                                key={item[mode]}
                                value={String(item[mode])}
                                className="gap-2 rounded-full px-3.5 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                            >
                                {mode === 'floor' ? floorTitle(item.floor, t) : t('propertyForm.units.saved.block', { name: item.block })}
                                {item.count > 0 && <span className="text-xs tabular-nums opacity-65">{formatNumber(item.count)}</span>}
                            </ToggleGroupItem>
                        ))}
                        <ToggleGroupItem
                            value="new"
                            className="gap-1.5 rounded-full border-dashed px-3.5 text-brand-ink aria-pressed:border-solid aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                        >
                            <PlusIcon data-icon="inline-start" />
                            {t(`unitPlacement.new.${mode}`)}
                        </ToggleGroupItem>
                    </ToggleGroup>
                    {!isNewPlace && <FieldError>{placeError}</FieldError>}
                </Field>
            )}

            <div className="grid gap-4 sm:grid-cols-3">
                {mode !== 'simple' && isNewPlace && (
                    <TextField
                        id={mode === 'floor' ? 'floor_number' : 'block'}
                        label={t(`unitPlacement.newLabel.${mode}`)}
                        value={placeValue}
                        onChange={typeNewPlace}
                        error={placeError}
                        {...(mode === 'floor' ? { type: 'number', inputMode: 'numeric', min: -5, max: 200 } : { maxLength: 50, autoCapitalize: 'characters' })}
                    />
                )}
                {mode === 'block' && (
                    <TextField
                        id="floor_number"
                        label={labels.floor}
                        value={values.floor_number}
                        onChange={(value) => onChange({ floor_number: value })}
                        error={errors.floor_number}
                        type="number"
                        inputMode="numeric"
                        min={-5}
                        max={200}
                        optional
                    />
                )}
                {numberField}
            </div>
        </div>
    );
}
