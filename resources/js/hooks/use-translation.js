import { translations } from '@/lib/translations';
import { useLayoutEffect, useSyncExternalStore } from 'react';

// Keep in sync with the inline script in resources/views/app.blade.php.
const STORAGE_KEY = 'estatecamp.locale';

export const LOCALES = {
    en: { name: 'English', dir: 'ltr', intl: 'en-AE' },
    ar: { name: 'العربية', dir: 'rtl', intl: 'ar-AE' },
};

const listeners = new Set();

let currentLocale = readStoredLocale();

function readStoredLocale() {
    try {
        const stored = window.localStorage.getItem(STORAGE_KEY);

        return stored in LOCALES ? stored : 'en';
    } catch {
        return 'en';
    }
}

function subscribe(listener) {
    listeners.add(listener);

    return () => listeners.delete(listener);
}

/**
 * @param {keyof LOCALES} locale
 */
export function setLocale(locale) {
    currentLocale = locale;

    try {
        window.localStorage.setItem(STORAGE_KEY, locale);
    } catch {
        // Storage can be unavailable (private mode); the choice lasts for this visit.
    }

    listeners.forEach((listener) => listener());
}

// A key is a dotted string, or an array of parts when a part itself contains
// dots (such as a route name).
const lookup = (dictionary, key) =>
    (Array.isArray(key) ? key : key.split('.')).reduce(
        (node, part) => node?.[part],
        dictionary,
    );

// Day strings (`2026-11-16`) arrive without a time zone, so they are read as
// local midnight to avoid shifting to the previous day.
const parseDay = (day) => new Date(`${day}T00:00:00`);

// Amounts from a million up are shown as millions or billions (AED 1.25M).
export const isLargeAmount = (value) => Math.abs(Number(value)) >= 1_000_000;

// Building a formatter is slow next to using one, so each is built once per language and currency.
const currencyFormatters = new Map();

const currencyFormatter = (intl, currency, style, options) => {
    const key = `${intl}:${currency}:${style}`;

    if (!currencyFormatters.has(key)) {
        currencyFormatters.set(key, new Intl.NumberFormat(intl, { style: 'currency', currency, numberingSystem: 'latn', ...options }));
    }

    return currencyFormatters.get(key);
};

const formatLargeAmount = (intl, value, currency) =>
    currencyFormatter(intl, currency, 'large', { notation: 'compact', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value);

const formatWholeAmount = (intl, value, currency) => currencyFormatter(intl, currency, 'whole', { maximumFractionDigits: 0 }).format(value);

const formatExactMoney = (intl, value, currency) =>
    currencyFormatter(intl, currency, 'exact', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);

function createTranslator(locale) {
    const { dir, intl } = LOCALES[locale];
    const pluralRules = new Intl.PluralRules(intl);
    const numberFormat = new Intl.NumberFormat(intl, { numberingSystem: 'latn' });
    const percentFormat = new Intl.NumberFormat(intl, {
        style: 'percent',
        maximumFractionDigits: 1,
        numberingSystem: 'latn',
    });
    const dateFormat = new Intl.DateTimeFormat(intl, {
        dateStyle: 'medium',
        numberingSystem: 'latn',
    });
    const longDateFormat = new Intl.DateTimeFormat(intl, {
        dateStyle: 'full',
        numberingSystem: 'latn',
    });

    /**
     * Translates a dotted key. `{name}` placeholders are filled from `params`
     * (numbers are formatted for the locale); an entry that is an object of
     * plural forms is chosen by `params.count`.
     */
    const t = (key, params = {}) => {
        let entry =
            lookup(translations[locale], key) ??
            lookup(translations.en, key) ??
            [key].flat().join('.');

        if (typeof entry === 'object') {
            entry = entry[pluralRules.select(params.count ?? 0)] ?? entry.other;
        }

        return entry.replace(/\{(\w+)\}/g, (placeholder, name) => {
            if (!(name in params)) {
                return placeholder;
            }

            return typeof params[name] === 'number'
                ? numberFormat.format(params[name])
                : params[name];
        });
    };

    return {
        locale,
        dir,
        isRtl: dir === 'rtl',
        t,
        /** Falls back to the stored name when a value has no translation. */
        tOr: (key, fallback) => lookup(translations[locale], key) ?? fallback,
        formatNumber: (value) => numberFormat.format(value),
        formatPercent: (value) => percentFormat.format(value / 100),
        /** Whole currency; a million or more is shortened (AED 1.25M, AED 2.5B). */
        formatCurrency: (value, currency) => (isLargeAmount(value) ? formatLargeAmount(intl, value, currency) : formatWholeAmount(intl, value, currency)),
        /** Currency with fils for payments and balances; a million or more is shortened (AED 1.25M). */
        formatMoney: (value, currency) => (isLargeAmount(value) ? formatLargeAmount(intl, value, currency) : formatExactMoney(intl, value, currency)),
        /** Currency with fils, never shortened: for invoices, receipts and vouchers, where every digit must show. */
        formatExactMoney: (value, currency) => formatExactMoney(intl, value, currency),
        formatDate: (day) => dateFormat.format(parseDay(day)),
        formatLongDate: (date) => longDateFormat.format(date),
    };
}

// One translator per language, shared by every component on the page.
const translators = new Map();

function translatorFor(locale) {
    if (!translators.has(locale)) {
        translators.set(locale, createTranslator(locale));
    }

    return translators.get(locale);
}

export function useTranslation() {
    const locale = useSyncExternalStore(subscribe, () => currentLocale);

    return translatorFor(locale);
}

/**
 * Sets `lang` and `dir` on <html> for the chosen language, and restores the
 * English defaults when the caller unmounts, so pages outside the app shell
 * are unaffected.
 */
export function useLocaleAttributes() {
    const { locale, dir } = useTranslation();

    useLayoutEffect(() => {
        document.documentElement.lang = locale;
        document.documentElement.dir = dir;

        return () => {
            document.documentElement.lang = 'en';
            document.documentElement.dir = 'ltr';
        };
    }, [locale, dir]);
}
