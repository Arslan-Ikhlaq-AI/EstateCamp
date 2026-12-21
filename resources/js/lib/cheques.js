import { addMonths, todayIso } from '@/hooks/use-leasing-format';

/**
 * Cheque schedules worked out in the browser the same way the server does
 * (Cheque::yearlyPeriods(), Cheque::currentYear() and each agreement's
 * plannedCheques()), so the forms show the real schedule as the terms change.
 */

export const chequeKey = (purpose, sequence) => `${purpose}:${sequence}`;

const round2 = (value) => Math.round(value * 100) / 100;

/**
 * `days` after a YYYY-MM-DD date (negative for before).
 */
export function addDays(isoDate, days) {
    const [year, month, day] = isoDate.split('-').map(Number);

    return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/**
 * Months from `from` up to (not including) `to`: whole months, then the rest
 * as a share of the month it falls in.
 */
export function monthsBetween(from, to) {
    let whole = 0;

    while (whole < 1200 && addMonths(from, whole + 1) <= to) {
        whole++;
    }

    const anchor = addMonths(from, whole);

    if (anchor >= to) {
        return whole;
    }

    const [year, month] = anchor.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${anchor}T00:00:00Z`)) / 86400000;

    return whole + days / daysInMonth;
}

/**
 * A term in whole months, counting its last day (1 Jan to 31 Dec is 12),
 * rounded as MaintenanceContract::termMonths() does.
 */
export function termMonths(start, end) {
    return Math.max(1, Math.round(monthsBetween(start, addDays(end, 1))));
}

/**
 * The agreement year today falls in; its cheques (and earlier ones) are needed now.
 */
export function currentChequeYear(start, end, today = todayIso()) {
    if (!start || !end) {
        return null;
    }

    let yearStart = start;

    while (addMonths(yearStart, 12) <= today && addMonths(yearStart, 12) <= end) {
        yearStart = addMonths(yearStart, 12);
    }

    const yearEnd = addDays(addMonths(yearStart, 12), -1);

    return { start: yearStart, end: yearEnd > end ? end : yearEnd };
}

/**
 * Which agreement year (0 for the first) a date falls in.
 */
export function agreementYear(start, date) {
    let year = 0;

    while (year < 100 && addMonths(start, 12 * (year + 1)) <= date) {
        year++;
    }

    return year;
}

/**
 * A line's rent from `from` to `to`, by month for the part it runs, as
 * Contract::lineRent().
 */
function lineRent(line, from, to) {
    const start = line.start > from ? line.start : from;
    const end = line.end < to ? line.end : to;

    return start > end ? 0 : round2((Number(line.monthly_rate) || 0) * monthsBetween(start, addDays(end, 1)));
}

/**
 * The rent of each line in the payment for `period`, as
 * Contract::paymentRents(): an equal share of its rent for the year when the
 * `sharing` payments split it, otherwise its rent for those months. Shares
 * are rounded as a running total, so the payment is the year's rent divided
 * by its payments to the fils, and every payment is the same.
 */
function paymentRents(lines, period, sharing) {
    let running = 0;

    return lines.map((line) => {
        if (line.start > period.end || line.end < period.start) {
            return 0;
        }

        if (sharing.length === 0) {
            return lineRent(line, period.start, period.end);
        }

        const payments = sharing.filter(({ start, end }) => line.start <= end && line.end >= start).length;
        const before = round2(running);
        running += lineRent(line, sharing[0].start, sharing[sharing.length - 1].end) / payments;

        return round2(round2(running) - before);
    });
}

/**
 * A client contract's cheques: `payments_per_year` in each contract year,
 * spread as a head lease's are (see leasePeriods()), each for what the
 * period's invoice should come to. The year's cheques are equal, even when
 * the count does not divide twelve and they cover unequal months. Its
 * deposit is kept apart, under Extra payments.
 */
export function planContractCheques(data) {
    const { start_date, end_date, payments_per_year, lines } = data;
    const perYear = Number(payments_per_year);

    if (!start_date || !end_date || end_date <= start_date || !perYear) {
        return [];
    }

    const datedLines = lines.map((line) => ({ ...line, start: line.start_date || start_date, end: line.end_date || end_date }));

    return leasePeriods(start_date, end_date, perYear)
        .map((period, index, periods) => {
            const yearStart = index - (index % perYear);
            const sharing = 12 % perYear === 0 ? [] : periods.slice(yearStart, yearStart + perYear);
            let total = 0;

            paymentRents(datedLines, period, sharing).forEach((amount, place) => {
                total += amount + round2((amount * (Number(datedLines[place].vat_rate) || 0)) / 100);
            });

            return {
                key: chequeKey('rent', index + 1),
                purpose: 'rent',
                sequence: index + 1,
                periodStart: period.start,
                periodEnd: period.end,
                chequeDate: period.start,
                amount: round2(total),
            };
        })
        .filter((row) => row.amount > 0);
}

/**
 * An agreement's payment periods, as Cheque::yearlyPeriods(): each year of
 * the term holds `perYear` of them, whole months from the start date and as
 * evenly spread as whole months allow. Head leases, client contracts and
 * maintenance contracts all use it.
 */
export function leasePeriods(start, end, perYear) {
    const monthsIn = (index) => 12 * Math.floor(index / perYear) + Math.floor((12 * (index % perYear)) / perYear);
    const periods = [];

    for (let index = 0; index < 600; index++) {
        const from = addMonths(start, monthsIn(index));

        if (from > end) {
            break;
        }

        const to = addDays(addMonths(start, monthsIn(index + 1)), -1);
        periods.push({ start: from, end: to > end ? end : to });
    }

    return periods;
}

/**
 * A head lease's cheques to the landlord: an equal share of the annual rent
 * for each of the year's `payments_per_year` instalments. Its security
 * deposit is kept apart, on the lease (see LeaseDepositFields).
 */
export function planLeaseCheques(data) {
    const { start_date, end_date, annual_rent, payments_per_year } = data;
    const perYear = Number(payments_per_year);
    const rent = Number(annual_rent);

    if (!start_date || !end_date || end_date <= start_date || !perYear || !rent) {
        return [];
    }

    const amount = round2(rent / perYear);

    return leasePeriods(start_date, end_date, perYear).map((period, index) => ({
        key: chequeKey('rent', index + 1),
        purpose: 'rent',
        sequence: index + 1,
        periodStart: period.start,
        periodEnd: period.end,
        chequeDate: period.start,
        amount,
    }));
}

/**
 * How many payments a maintenance contract's value splits into, as
 * MaintenanceContract::paymentCount(): one per visit, or one per cheque at
 * `payments_per_year` cheques a year over the term.
 */
export function maintenancePaymentCount(data, visits) {
    const { start_date, end_date, payment_terms, payments_per_year } = data;

    if (payment_terms === 'per_visit') {
        return visits;
    }

    return !start_date || !end_date || end_date <= start_date ? 0 : Math.max(1, leasePeriods(start_date, end_date, Number(payments_per_year) || 1).length);
}

/**
 * A maintenance contract's cheques to the contractor, as its
 * plannedCheques(): `payments_per_year` a year, spread as a head lease's
 * are, each an equal share of the value (the last taking what rounding
 * leaves over). A contract paid per visit has none.
 */
export function planMaintenanceCheques(data) {
    const { start_date, end_date, contract_value, payment_terms, payments_per_year } = data;
    const value = Number(contract_value);

    if (!start_date || !end_date || end_date <= start_date || !(value > 0) || payment_terms === 'per_visit') {
        return [];
    }

    const periods = leasePeriods(start_date, end_date, Number(payments_per_year) || 1);
    const count = periods.length;
    const each = round2(value / count);

    return periods.map((period, index) => ({
        key: chequeKey('rent', index + 1),
        purpose: 'rent',
        sequence: index + 1,
        periodStart: period.start,
        periodEnd: period.end,
        chequeDate: period.start,
        amount: index === count - 1 ? round2(value - each * (count - 1)) : each,
    }));
}

export const emptyChequeEntry = () => ({
    id: null,
    status: 'pending',
    cheque_status: null,
    locked: false,
    cheque_date: '',
    amount: '',
    cheque_number: '',
    bank_name: '',
    account_holder: '',
    front_image: null,
    back_image: null,
    remove_front_image: false,
    remove_back_image: false,
    front_image_url: null,
    back_image_url: null,
    collected: false,
});

/**
 * The form's entries for stored cheques, keyed by place in the schedule. A
 * date or amount that matches the plan is left blank so it keeps following
 * the terms.
 */
export function initialChequeEntries(cheques = [], plan = []) {
    const planned = Object.fromEntries(plan.map((row) => [row.key, row]));

    return Object.fromEntries(
        cheques.map((cheque) => {
            const row = planned[cheque.key];

            return [
                cheque.key,
                {
                    ...emptyChequeEntry(),
                    id: cheque.id,
                    status: cheque.status,
                    cheque_status: cheque.cheque_status,
                    locked: cheque.locked,
                    cheque_date: row?.chequeDate === cheque.cheque_date ? '' : cheque.cheque_date,
                    amount: row && Math.abs(row.amount - cheque.amount) < 0.005 ? '' : String(cheque.amount),
                    cheque_number: cheque.cheque_number ?? '',
                    bank_name: cheque.bank_name ?? '',
                    account_holder: cheque.account_holder ?? '',
                    front_image_url: cheque.front_image_url,
                    back_image_url: cheque.back_image_url,
                    collected: cheque.status !== 'pending',
                },
            ];
        }),
    );
}

/**
 * The rows the form shows: the plan merged with what was entered. Once a
 * cheque has reached the bank the server keeps the stored schedule, so the
 * stored cheques are shown instead of the plan. Each row keeps its stored
 * cheque (`saved`, or null) so only changes need sending.
 */
export function scheduleRows(plan, entries, stored = [], isKept = false) {
    const savedByKey = Object.fromEntries(stored.map((cheque) => [cheque.key, cheque]));
    const base = isKept
        ? stored.map((cheque) => ({
              key: cheque.key,
              purpose: cheque.purpose,
              sequence: cheque.sequence,
              periodStart: cheque.period_start,
              periodEnd: cheque.period_end,
              chequeDate: cheque.cheque_date,
              amount: cheque.amount,
          }))
        : plan;

    return base.map((row) => {
        const entry = entries[row.key] ?? emptyChequeEntry();

        return {
            ...row,
            entry,
            chequeDate: entry.cheque_date || row.chequeDate,
            amount: entry.amount !== '' && entry.amount !== null ? Number(entry.amount) : row.amount,
            locked: entry.locked,
            saved: savedByKey[row.key] ?? null,
        };
    });
}

const CHEQUE_DETAILS = ['cheque_number', 'bank_name', 'account_holder'];

/**
 * What the form sends: one entry per cheque still to present, in order,
 * with its date and amount. The details, photos and photo removals are
 * only sent when they differ from the stored cheque (the server keeps what
 * is left out), so a long schedule with little entered stays small. With
 * `withCollected`, each entry also says whether the cheque is collected.
 */
export function chequePayload(rows, { withCollected = false } = {}) {
    return rows
        .filter((row) => !row.locked)
        .map(({ key, chequeDate, amount, entry, saved }) => {
            const payload = { key, cheque_date: chequeDate, amount };

            if (withCollected) {
                payload.collected = Boolean(entry.collected);
            }

            CHEQUE_DETAILS.filter((field) => (entry[field] ?? '') !== (saved?.[field] ?? '')).forEach((field) => {
                payload[field] = entry[field];
            });

            ['front_image', 'back_image'].filter((field) => entry[field]).forEach((field) => {
                payload[field] = entry[field];
            });

            ['remove_front_image', 'remove_back_image'].filter((field) => entry[field]).forEach((field) => {
                payload[field] = true;
            });

            return payload;
        });
}

/**
 * Whether a row's cheque is in hand with everything this year needs. With
 * `withCollected`, it is whether the cheque is marked collected.
 */
export function isChequeReady(row, withCollected = false) {
    const { entry } = row;
    const hasFront = Boolean(entry.front_image) || (Boolean(entry.front_image_url) && !entry.remove_front_image);

    if (withCollected) {
        return row.locked || Boolean(entry.collected);
    }

    return row.locked || (Boolean(entry.cheque_number?.trim()) && Boolean(entry.bank_name?.trim()) && hasFront);
}
