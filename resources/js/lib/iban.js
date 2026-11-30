/**
 * IBAN lengths, the same as App\Rules\Iban checks on save, so the form stops
 * taking characters once the IBAN is as long as its country makes them.
 */

const IBAN_LENGTHS = {
    AD: 24, AE: 23, AL: 28, AT: 20, AZ: 28, BA: 20, BE: 16, BG: 22, BH: 22, BI: 27,
    BR: 29, BY: 28, CH: 21, CR: 22, CY: 28, CZ: 24, DE: 22, DJ: 27, DK: 18, DO: 28,
    EE: 20, EG: 29, ES: 24, FI: 18, FK: 18, FO: 18, FR: 27, GB: 22, GE: 22, GI: 23,
    GL: 18, GR: 27, GT: 28, HN: 28, HR: 21, HU: 28, IE: 22, IL: 23, IQ: 23, IS: 26,
    IT: 27, JO: 30, KW: 30, KZ: 20, LB: 28, LC: 32, LI: 21, LT: 20, LU: 20, LV: 21,
    LY: 25, MC: 27, MD: 24, ME: 22, MK: 19, MN: 20, MR: 27, MT: 31, MU: 30, NI: 28,
    NL: 18, NO: 15, OM: 23, PK: 24, PL: 28, PS: 29, PT: 25, QA: 29, RO: 24, RS: 22,
    RU: 33, SA: 24, SC: 31, SD: 18, SE: 24, SI: 19, SK: 24, SM: 27, SO: 23, ST: 25,
    SV: 28, TL: 23, TN: 24, TR: 26, UA: 29, VA: 22, VG: 24, XK: 20, YE: 30,
};

const LONGEST_IBAN = 34;

const isIbanCharacter = (character) => /[a-z0-9]/i.test(character);

/**
 * How many letters and digits an IBAN has, leaving out the spaces banks print
 * between its groups of four.
 */
export const ibanCharacterCount = (iban) => [...iban].filter(isIbanCharacter).length;

/**
 * How long an IBAN can be, from the country its first two letters name.
 */
export function ibanLength(iban) {
    const country = [...iban].filter(isIbanCharacter).slice(0, 2).join('').toUpperCase();

    return IBAN_LENGTHS[country] ?? LONGEST_IBAN;
}

/**
 * The IBAN as typed, cut off once it has as many letters and digits as its
 * country's IBANs; spaces are kept and don't count.
 */
export function limitIban(iban) {
    const length = ibanLength(iban);
    let count = 0;

    for (let index = 0; index < iban.length; index++) {
        if (isIbanCharacter(iban[index]) && ++count > length) {
            return iban.slice(0, index).trimEnd();
        }
    }

    return iban;
}
