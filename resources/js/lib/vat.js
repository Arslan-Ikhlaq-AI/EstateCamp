import { addMonths, todayIso } from '@/hooks/use-leasing-format';
import { addDays, leasePeriods, monthsBetween, planLeaseCheques } from '@/lib/cheques';

/**
 * The VAT on the forms, worked out in the browser the same way the server
 * does (HasVat and each model's vatYears()): VAT is part of the money, as a
 * percentage of it or an exact amount, for each year of an agreement.
 */

const round2 = (value) => Math.round(value * 100) / 100;
const number = (value) => Number.parseFloat(value) || 0;

/**
 * What `rate` percent of `base` comes to.
 */
export const vatShare = (base, rate) => round2((number(base) * number(rate)) / 100);

/**
 * A client contract's years, each with its rent (`base`) and the VAT
 * charged on top of it (`onTop`), as shops have.
 */
export function contractVatYears({ start_date, end_date, lines }) {
    if (!start_date || !end_date || end_date <= start_date) {
        return [];
    }

    return leasePeriods(start_date, end_date, 1).map((year) => {
        let base = 0;
        let onTop = 0;

        for (const line of lines) {
            const from = [line.start_date || start_date, year.start].sort()[1];
            const to = [line.end_date || end_date, year.end].sort()[0];

            if (from <= to) {
                const rent = round2(number(line.monthly_rate) * monthsBetween(from, addDays(to, 1)));
                base += rent;
                onTop += round2((rent * number(line.vat_rate)) / 100);
            }
        }

        return { ...year, base: round2(base), onTop: round2(onTop) };
    });
}

/**
 * A short-term rental's years begun so far, twelve months of rent each; the
 * first when it has not started yet.
 */
export function rentalVatYears({ start_date, monthly_rent, vat_rate }) {
    const years = [];

    for (let index = 0; start_date && index < 100; index++) {
        const start = addMonths(start_date, 12 * index);

        if (index > 0 && start > todayIso()) {
            break;
        }

        years.push({
            start,
            end: addDays(addMonths(start_date, 12 * (index + 1)), -1),
            base: round2(number(monthly_rent) * 12),
            onTop: round2(vatShare(monthly_rent, vat_rate) * 12),
        });
    }

    return years;
}

/**
 * A landlord contract's years, each with what its cheques come to.
 */
export function leaseVatYears(terms) {
    const perYear = Number(terms.payments_per_year);
    const years = [];

    planLeaseCheques(terms).forEach((cheque, index) => {
        const year = Math.floor(index / perYear);
        years[year] ??= { start: cheque.periodStart, end: cheque.periodEnd, base: 0, onTop: 0 };
        years[year].end = cheque.periodEnd;
        years[year].base = round2(years[year].base + cheque.amount);
    });

    return years;
}

/**
 * The form values for the VAT on single money, from what is saved.
 */
export function singleVatValues(vat = null, prefix = '') {
    return {
        [`${prefix}vat_type`]: vat?.basis ?? 'none',
        [`${prefix}vat_percentage`]: vat?.rate ?? 5,
        [`${prefix}vat_amount`]: vat?.basis === 'amount' ? vat.total : '',
    };
}

/**
 * The form values for an agreement's VAT. Nothing is chosen yet while none
 * is saved, so it can follow the rent (see vatTypeOf()).
 */
export function yearlyVatValues(vat = null) {
    return {
        vat_type: vat?.basis ?? null,
        vat_percentage: vat?.rate ?? 5,
        vat_years: (vat?.years ?? []).map((year) => ({ amount: year.amount, settled_on: year.settledOn ?? '' })),
    };
}

/**
 * The agreement's kind of VAT: the one chosen, or until then the VAT
 * already charged on top of the rent, if any.
 */
export function vatTypeOf(data, years) {
    const hasOnTop = years.some((year) => year.onTop > 0);

    if (data.vat_type === null) {
        return hasOnTop ? 'on_top' : 'none';
    }

    return data.vat_type;
}

/**
 * Each year with its VAT and the day it was received or paid. Until they
 * are typed, an exact amount follows the first year's, and the day is the
 * one the year begins once it has begun.
 */
export function vatYearRows(data, years) {
    const type = vatTypeOf(data, years);

    return years.map((year, index) => {
        const typed = data.vat_years[index] ?? {};
        const given = typed.amount ?? data.vat_years[0]?.amount ?? '';

        return {
            ...year,
            amount: { percentage: vatShare(year.base, data.vat_percentage), on_top: year.onTop, amount: given }[type] ?? 0,
            settledOn: typed.settled_on ?? (type !== 'on_top' && year.start <= todayIso() ? year.start : ''),
        };
    });
}

/**
 * An agreement's VAT as its request takes it.
 */
export function vatPayload(data, years) {
    const type = vatTypeOf(data, years);

    return {
        vat_type: type,
        vat_years: type === 'none' ? [] : vatYearRows(data, years).map((row) => ({ amount: type === 'amount' ? row.amount : '', settled_on: row.settledOn })),
    };
}
