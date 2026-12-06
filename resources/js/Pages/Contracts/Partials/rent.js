/**
 * VAT on a shop's rent; homes are exempt. Matches ContractLine::SHOP_VAT_RATE.
 */
const SHOP_VAT_RATE = 5;

const round2 = (value) => Math.round(value * 100) / 100;

/**
 * The unit a line rents, from the form's property options.
 */
function unitOf(line, properties) {
    const property = properties.find((item) => item.id === line.property_id);

    return {
        room: property?.rooms.find((room) => room.id === line.room_id),
        apartment: property?.apartments.find((apartment) => apartment.id === line.apartment_id),
        shop: property?.shops.find((shop) => shop.id === line.shop_id),
    }[line.unit_type];
}

/**
 * A line's list price for a month: the room's, apartment's or shop's rent,
 * which is what its last agreement let it at. Null when the unit has none.
 */
export function standardRent(line, properties) {
    const unit = unitOf(line, properties);

    return unit?.rate ?? null;
}

/**
 * How many people the chosen rooms sleep together; apartments and shops add none.
 */
export function sleepsTotal(lines, properties) {
    return lines.reduce((sum, line) => sum + (line.unit_type === 'room' ? (unitOf(line, properties)?.capacity ?? 0) : 0), 0);
}

/**
 * The list price of every line together, or null when any unit has none.
 */
export function standardTotal(lines, properties) {
    const rents = lines.map((line) => standardRent(line, properties));

    return rents.length > 0 && rents.every((rent) => rent !== null) ? round2(rents.reduce((sum, rent) => sum + rent, 0)) : null;
}

/**
 * The monthly rent divided equally into `count` shares, rounded to the fils,
 * the last share taking what rounding leaves. Matches SharesRentEvenly::evenShares().
 */
export function evenShares(monthlyRent, count) {
    if (count < 1) {
        return [];
    }

    const total = Number(monthlyRent) || 0;
    const share = round2(total / count);

    return [...Array(count - 1).fill(share), round2(total - share * (count - 1))];
}

/**
 * The lines with the contract's monthly rent shared equally between them,
 * the way ContractLine::shareRent() does it on save; each unit takes its
 * share as its monthly rent. New lines rent one unit, with VAT on a shop.
 */
export function shareRent(lines, monthlyRent) {
    const shares = evenShares(monthlyRent, lines.length);

    return lines.map((line, index) => ({
        ...line,
        monthly_rate: shares[index],
        vat_rate: line.vat_rate ?? (line.unit_type === 'shop' ? SHOP_VAT_RATE : 0),
    }));
}

/**
 * What one payment comes to at `monthly` a month when the client pays
 * `perYear` times a year, as [least, most]. They are the same when the count
 * divides twelve (three months each for four a year); otherwise payments
 * cover one month more or less (two or three months for five a year), as
 * Cheque::yearlyPeriods() spaces them.
 */
export function paymentRange(monthly, perYear) {
    const count = Number(perYear) || 12;

    return [round2(monthly * Math.floor(12 / count)), round2(monthly * Math.ceil(12 / count))];
}
