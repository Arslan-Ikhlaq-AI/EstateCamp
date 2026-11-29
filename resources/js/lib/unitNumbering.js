/**
 * The most units one batch can hold, the same as the most units a property
 * can have (the server allows no more).
 */
export const MAX_BATCH_SIZE = 10000;

/**
 * Numbers counting up from `first`, keeping its prefix and zero padding, as
 * the server does: "101" gives 101, 102, …; "S-09" gives S-09, S-10, ….
 */
export function unitNumbers(first, count) {
    const match = String(first ?? '').trim().match(/^(.*?)(\d+)$/);
    const total = Number(count);

    if (!match || !Number.isInteger(total) || total < 1) {
        return [];
    }

    const [, prefix, digits] = match;

    return Array.from({ length: Math.min(total, MAX_BATCH_SIZE) }, (_, offset) => prefix + String(Number(digits) + offset).padStart(digits.length, '0'));
}

export const unitCount = (batches) => batches.reduce((sum, batch) => sum + unitNumbers(batch.first_number, batch.count).length, 0);

/**
 * Unit numbers in the order people read them: 9 before 10, A-2 before A-10.
 */
export const compareUnitNumbers = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });

/**
 * The number after the highest of `numbers` that is not in `taken` (lower
 * case), or `fallback` (or the first free one after it) when none of them
 * ends in a digit.
 */
export function nextFreeNumber(numbers, taken, fallback) {
    const highest = numbers.filter((number) => /\d$/.test(number)).sort(compareUnitNumbers).at(-1);
    let candidate = highest ? unitNumbers(highest, 2)[1] : fallback;

    for (let tries = 0; taken.has(candidate.toLowerCase()) && tries < MAX_BATCH_SIZE; tries++) {
        const [, next] = unitNumbers(candidate, 2);

        if (!next) {
            break;
        }

        candidate = next;
    }

    return candidate;
}

/**
 * The first unit number of a floor or block: the prefix followed by 1, padded to as
 * many digits as the count needs (at least two). Prefix 1 with twelve rooms
 * gives 101 to 112, and A- gives A-01 to A-12. With no prefix the units are
 * numbered from 1.
 */
export function firstNumber(prefix, count) {
    const start = String(prefix ?? '').trim();

    if (start === '') {
        return '1';
    }

    const digits = Math.max(2, String(Math.trunc(Number(count)) || 0).length);

    return start + '1'.padStart(digits, '0');
}

/**
 * The prefix a floor's or block's units start with: the floor number (G for the ground floor,
 * B1 for the first basement) or the block name and a dash.
 */
export function defaultPrefix(mode, place) {
    const value = String(place ?? '').trim();

    if (value === '') {
        return '';
    }

    if (mode === 'block') {
        return `${value}-`;
    }

    const floor = Number(value);

    if (!Number.isInteger(floor)) {
        return '';
    }

    return floor === 0 ? 'G' : floor < 0 ? `B${-floor}` : String(floor);
}

/**
 * Block names in order: A to Z, then AA, AB, ….
 */
export function blockName(index) {
    let name = '';

    for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) {
        name = String.fromCharCode(65 + ((rest - 1) % 26)) + name;
    }

    return name;
}

/**
 * Where a block name falls in that order, or null when it is not letters.
 */
export function blockIndex(name) {
    const letters = String(name ?? '').trim().toUpperCase();

    if (!/^[A-Z]+$/.test(letters)) {
        return null;
    }

    return [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}
