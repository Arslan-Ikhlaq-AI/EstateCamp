/**
 * Well-known cities of the Gulf countries most properties are in, offered as
 * one-tap picks under the city field and used to tell the country from a
 * typed city. Other countries get the cities the company has used.
 */
export const CITIES = {
    AE: ['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Ras Al Khaimah', 'Fujairah', 'Umm Al Quwain', 'Al Ain'],
    SA: ['Riyadh', 'Jeddah', 'Dammam', 'Al Khobar', 'Jubail', 'Mecca', 'Medina', 'Yanbu'],
    QA: ['Doha', 'Al Wakrah', 'Al Rayyan', 'Lusail', 'Al Khor', 'Mesaieed'],
    OM: ['Muscat', 'Sohar', 'Salalah', 'Duqm', 'Nizwa'],
    KW: ['Kuwait City', 'Al Ahmadi', 'Hawalli', 'Al Jahra', 'Farwaniya'],
    BH: ['Manama', 'Muharraq', 'Riffa', 'Isa Town', 'Hamad Town'],
};

/**
 * A place name reduced to its letters and digits in lower case, so "Abu
 * Dhabi", "abu-dhabi" and "AbuDhabi" are the same city.
 */
export const placeKey = (name) => (name ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/**
 * Other spellings of those cities, in English and Arabic, as place keys.
 */
const CITY_ALIASES = {
    rak: 'AE',
    dxb: 'AE',
    auh: 'AE',
    دبي: 'AE',
    أبوظبي: 'AE',
    ابوظبي: 'AE',
    الشارقة: 'AE',
    عجمان: 'AE',
    رأسالخيمة: 'AE',
    راسالخيمة: 'AE',
    الفجيرة: 'AE',
    أمالقيوين: 'AE',
    امالقيوين: 'AE',
    العين: 'AE',
    makkah: 'SA',
    madinah: 'SA',
    khobar: 'SA',
    الرياض: 'SA',
    جدة: 'SA',
    الدمام: 'SA',
    الخبر: 'SA',
    مكة: 'SA',
    الدوحة: 'QA',
    مسقط: 'OM',
    kuwait: 'KW',
    الكويت: 'KW',
    المنامة: 'BH',
};

/**
 * The country a typed city is in: one of the company's own places first,
 * then the well-known cities. Null when the city is not known.
 *
 * @param {string} city
 * @param {Array<{country_code: string, city: string}>} places
 * @return {string|null}
 */
export function countryOfCity(city, places = []) {
    const key = placeKey(city);

    if (!key) {
        return null;
    }

    return (
        places.find((place) => placeKey(place.city) === key)?.country_code ??
        Object.keys(CITIES).find((code) => CITIES[code].some((name) => placeKey(name) === key)) ??
        CITY_ALIASES[key] ??
        null
    );
}

/**
 * The cities to offer for a country: the company's own first, then the
 * well-known ones, each once.
 *
 * @return {string[]}
 */
export function citySuggestions(countryCode, places = [], limit = 8) {
    const names = [...places.filter((place) => place.country_code === countryCode).map((place) => place.city), ...(CITIES[countryCode] ?? [])];

    return names.filter((name, index) => names.findIndex((other) => placeKey(other) === placeKey(name)) === index).slice(0, limit);
}

/**
 * A country's flag, made from the two regional-indicator letters of its code.
 */
export const flagOf = (code) => (code ? String.fromCodePoint(...[...code.toUpperCase()].map((letter) => 0x1f1a5 + letter.charCodeAt(0))) : '');

const namers = new Map();

/**
 * A country's name in a language such as "en-AE" or "ar-AE", or the code
 * itself when the browser does not know it.
 */
export function countryNameIn(code, intl) {
    if (!code) {
        return '';
    }

    if (!namers.has(intl)) {
        namers.set(intl, new Intl.DisplayNames([intl], { type: 'region' }));
    }

    try {
        return namers.get(intl).of(code) ?? code;
    } catch {
        return code;
    }
}
