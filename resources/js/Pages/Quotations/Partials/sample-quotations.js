/**
 * Sample quotations for the quotations preview, used until quotations have a
 * backend. Dates count from today, so the sample always reads as current.
 * Names, titles and lines are sample content, not interface text, so they
 * are not translated.
 *
 * Three kinds: a `landlord` lease proposal (to take a building on a head
 * lease), a `client` accommodation quote (rooms for a company's staff) and
 * a `marketing` offer (a rate card sent to many prospects at once).
 */
export const SAMPLE_CURRENCY = 'AED';

const twoDigits = (number) => String(number).padStart(2, '0');

/** A local date as YYYY-MM-DD. */
const isoDay = (date) => [date.getFullYear(), twoDigits(date.getMonth() + 1), twoDigits(date.getDate())].join('-');

/** The day `offset` days from today, as YYYY-MM-DD. */
export function dayFromToday(offset) {
    const day = new Date();
    day.setDate(day.getDate() + offset);

    return isoDay(day);
}

/** A moment `offset` days from today at `time`, as an ISO string. */
export function momentFromToday(offset, time) {
    return `${dayFromToday(offset)}T${time}:00`;
}

/**
 * The moment `minutes` before now, as an ISO string. Used for what happened
 * today, which a fixed time of day would put in the future early in the day.
 */
export function minutesAgo(minutes) {
    const moment = new Date(Date.now() - minutes * 60_000);

    return `${isoDay(moment)}T${twoDigits(moment.getHours())}:${twoDigits(moment.getMinutes())}:00`;
}

const quotations = [
    {
        number: 'QT-2026-0148',
        type: 'client',
        status: 'viewed',
        title: 'Accommodation for 120 workers at Al Quoz',
        recipient: { name: 'Gulf Horizon Contracting LLC', contact: 'Mohammed Saleh', email: 'm.saleh@gulfhorizon.example', phone: '+971 50 412 7781' },
        property: 'Al Quoz Camp 2',
        preparedBy: 'Sara Haddad',
        created: -6,
        sent: -5,
        validFor: 14,
        firstViewed: [-5, '14:20'],
        lastViewed: minutesAgo(38),
        views: 6,
        readMinutes: 7,
        viewsByDay: [2, 0, 1, 0, 1, 2],
        period: 'month',
        termMonths: 12,
        paymentsPerYear: 4,
        deposit: 54000,
        lines: [
            { description: 'Dormitory room, sleeps 8', detail: 'Block B, first floor, with an attached washroom', quantity: 15, rate: 3600 },
            { description: 'Electricity and water', detail: 'Capped at AED 150 per room a month', quantity: 15, rate: 150 },
            { description: 'Housekeeping and security', detail: 'Daily cleaning of shared areas, guards around the clock', quantity: 1, rate: 0 },
        ],
    },
    {
        number: 'QT-2026-0147',
        type: 'landlord',
        status: 'viewed',
        title: 'Five-year lease of Building 4, Al Quoz Industrial 3',
        recipient: { name: 'Khalid Al Suwaidi', contact: 'Khalid Al Suwaidi', email: 'khalid.suwaidi@example.ae', phone: '+971 55 230 9914' },
        property: 'Building 4, Al Quoz Industrial 3',
        preparedBy: 'Fatima Al Mansoori',
        created: -4,
        sent: -3,
        validFor: 21,
        firstViewed: [-3, '18:05'],
        lastViewed: minutesAgo(131),
        views: 3,
        readMinutes: 12,
        viewsByDay: [1, 0, 0, 2],
        period: 'year',
        termMonths: 60,
        paymentsPerYear: 6,
        rentFreeMonths: 2,
        deposit: 72500,
        lines: [
            { description: 'Annual rent for the whole building', detail: 'Ground + 2, 64 rooms and 4 shops, as seen on our visit', quantity: 1, rate: 1450000 },
            { description: 'Building maintenance and AMCs', detail: 'Taken on by us for the whole lease', quantity: 1, rate: 0 },
        ],
    },
    {
        number: 'QT-2026-0146',
        type: 'client',
        status: 'accepted',
        title: 'Staff rooms for the Jebel Ali port team',
        recipient: { name: 'Crescent Builders', contact: 'Priya Menon', email: 'priya.menon@crescentbuilders.example', phone: '+971 52 118 4420' },
        property: 'Jebel Ali Camp',
        preparedBy: 'Sara Haddad',
        created: -12,
        sent: -11,
        validFor: 14,
        firstViewed: [-11, '10:02'],
        lastViewed: [-1, '16:02'],
        views: 9,
        readMinutes: 15,
        viewsByDay: [3, 1, 0, 2, 0, 0, 1, 0, 0, 0, 2],
        decided: [-1, '16:02'],
        decision: { by: 'Priya Menon', note: 'Approved by our project director. We would like to move in from the 1st of next month.' },
        period: 'month',
        termMonths: 12,
        paymentsPerYear: 12,
        deposit: 31200,
        lines: [
            { description: 'Shared room, sleeps 4', detail: 'Block A, ground floor', quantity: 10, rate: 2600 },
            { description: 'Supervisor room, sleeps 2', detail: 'Block A, first floor, with a kitchenette', quantity: 2, rate: 2600 },
        ],
    },
    {
        number: 'QT-2026-0145',
        type: 'marketing',
        status: 'viewed',
        title: 'Winter rates for worker accommodation',
        recipient: { name: 'Construction & facilities companies', contact: null, email: null },
        property: 'All camps',
        preparedBy: 'Fatima Al Mansoori',
        created: -9,
        sent: -8,
        validFor: 30,
        firstViewed: [-8, '09:30'],
        lastViewed: minutesAgo(14),
        audience: { sent: 48, opened: 31, clicked: 14, interested: 6, segments: ['Construction', 'Facilities management'] },
        period: 'month',
        lines: [
            { description: 'Dormitory room, sleeps 8', detail: 'Air-conditioned, attached washroom', rate: 3400 },
            { description: 'Shared room, sleeps 4', detail: 'For foremen and technicians', rate: 2600 },
            { description: 'Supervisor room, sleeps 2', detail: 'With a kitchenette', rate: 2200 },
            { description: 'Shop unit', detail: 'Ground floor, facing the camp entrance', rate: 4500 },
        ],
    },
    {
        number: 'QT-2026-0144',
        type: 'landlord',
        status: 'accepted',
        title: 'Head lease of Mussafah Block C',
        recipient: { name: 'Al Barsha Holdings', contact: 'Yousef Al Hammadi', email: 'leasing@albarsha.example', phone: '+971 2 555 0192' },
        property: 'Mussafah Block C',
        preparedBy: 'Rashid Khan',
        created: -20,
        sent: -19,
        validFor: 21,
        firstViewed: [-19, '11:40'],
        lastViewed: [-14, '15:10'],
        views: 5,
        readMinutes: 18,
        viewsByDay: [2, 1, 0, 0, 1, 1],
        decided: [-14, '15:10'],
        decision: { by: 'Yousef Al Hammadi', note: 'Agreed on 4 cheques a year. Please send the lease for signing.' },
        period: 'year',
        termMonths: 36,
        paymentsPerYear: 4,
        rentFreeMonths: 1,
        deposit: 49000,
        lines: [{ description: 'Annual rent for the whole block', detail: '48 rooms over 3 floors', quantity: 1, rate: 980000 }],
    },
    {
        number: 'QT-2026-0143',
        type: 'client',
        status: 'sent',
        title: 'Rooms for 40 drivers in Mussafah',
        recipient: { name: 'Bluewave Logistics', contact: 'Daniel Pereira', email: 'daniel.p@bluewave.example', phone: '+971 56 702 3318' },
        property: 'Mussafah Camp',
        preparedBy: 'Sara Haddad',
        created: -2,
        sent: -1,
        validFor: 14,
        views: 0,
        period: 'month',
        termMonths: 6,
        paymentsPerYear: 12,
        deposit: 19500,
        lines: [{ description: 'Dormitory room, sleeps 8', detail: 'Block 2, ground floor', quantity: 5, rate: 3900 }],
    },
    {
        number: 'QT-2026-0141',
        type: 'client',
        status: 'accepted',
        title: 'Renewal for Sandstone Facilities',
        recipient: { name: 'Sandstone Facilities Management', contact: 'Hassan Qureshi', email: 'h.qureshi@sandstone.example', phone: '+971 50 990 1276' },
        property: 'DIP Staff Residence',
        preparedBy: 'Rashid Khan',
        created: -24,
        sent: -23,
        validFor: 14,
        firstViewed: [-23, '13:15'],
        lastViewed: [-18, '12:00'],
        views: 4,
        readMinutes: 6,
        decided: [-18, '12:00'],
        decision: { by: 'Hassan Qureshi', note: 'Happy to renew on the same terms.' },
        period: 'month',
        termMonths: 12,
        paymentsPerYear: 4,
        deposit: 50500,
        lines: [{ description: 'Staff room, sleeps 4', detail: 'Same 14 rooms as the current contract', quantity: 14, rate: 3607 }],
    },
    {
        number: 'QT-2026-0139',
        type: 'client',
        status: 'declined',
        title: 'Accommodation for a 3-month shutdown crew',
        recipient: { name: 'Falcon Ridge Engineering', contact: 'Anil Kumar', email: 'anil.k@falconridge.example', phone: '+971 54 331 8890' },
        property: 'Jebel Ali Camp',
        preparedBy: 'Sara Haddad',
        created: -30,
        sent: -29,
        validFor: 14,
        firstViewed: [-29, '09:12'],
        lastViewed: [-25, '17:30'],
        views: 3,
        readMinutes: 4,
        decided: [-25, '17:30'],
        decision: { by: 'Anil Kumar', note: 'We found rooms closer to the site. Thank you for the quick offer.' },
        period: 'month',
        termMonths: 3,
        paymentsPerYear: 12,
        deposit: 28800,
        lines: [{ description: 'Dormitory room, sleeps 8', detail: 'Block C, second floor', quantity: 8, rate: 3600 }],
    },
    {
        number: 'QT-2026-0137',
        type: 'landlord',
        status: 'declined',
        title: 'Lease of the Sonapur plot with labour blocks',
        recipient: { name: 'Mirage Real Estate', contact: 'Layla Haddad', email: 'layla@mirage-re.example', phone: '+971 4 388 2210' },
        property: 'Sonapur Plot 17',
        preparedBy: 'Fatima Al Mansoori',
        created: -40,
        sent: -39,
        validFor: 21,
        firstViewed: [-38, '10:30'],
        lastViewed: [-33, '11:00'],
        views: 2,
        readMinutes: 5,
        decided: [-33, '11:00'],
        decision: { by: 'Layla Haddad', note: 'The owner has accepted a higher offer.' },
        period: 'year',
        termMonths: 60,
        paymentsPerYear: 4,
        deposit: 105000,
        lines: [{ description: 'Annual rent for the plot and 3 blocks', detail: '120 rooms in all', quantity: 1, rate: 2100000 }],
    },
    {
        number: 'QT-2026-0135',
        type: 'client',
        status: 'expired',
        title: 'Rooms for an events team in Dubai South',
        recipient: { name: 'Oasis Marine Services', contact: 'Grace Fernandes', email: 'grace.f@oasismarine.example', phone: '+971 58 642 7703' },
        property: 'DIP Staff Residence',
        preparedBy: 'Sara Haddad',
        created: -45,
        sent: -44,
        validFor: 14,
        firstViewed: [-43, '12:00'],
        lastViewed: [-43, '12:00'],
        views: 1,
        readMinutes: 2,
        period: 'month',
        termMonths: 4,
        paymentsPerYear: 12,
        deposit: 10400,
        lines: [{ description: 'Shared room, sleeps 4', detail: 'Short stay, furnished', quantity: 4, rate: 2600 }],
    },
    {
        number: 'QT-2026-0138',
        type: 'marketing',
        status: 'expired',
        title: 'Ramadan offer: first month at half rent',
        recipient: { name: 'Hospitality & retail companies', contact: null, email: null },
        property: 'Al Quoz Camp 2, Mussafah Camp',
        preparedBy: 'Fatima Al Mansoori',
        created: -60,
        sent: -59,
        validFor: 30,
        firstViewed: [-59, '10:00'],
        lastViewed: [-35, '13:00'],
        audience: { sent: 36, opened: 22, clicked: 9, interested: 4, segments: ['Hospitality', 'Retail'] },
        period: 'month',
        lines: [
            { description: 'Dormitory room, sleeps 8', detail: 'First month at half rent', rate: 3400 },
            { description: 'Shared room, sleeps 4', detail: 'First month at half rent', rate: 2600 },
        ],
    },
    {
        number: 'QT-2026-0149',
        type: 'landlord',
        status: 'sent',
        title: 'Lease proposal for the DIP warehouse conversion',
        recipient: { name: 'Al Noor Properties', contact: 'Saeed Al Marri', email: 'saeed@alnoor.example', phone: '+971 4 341 7700' },
        property: 'DIP Warehouse 12',
        preparedBy: 'Rashid Khan',
        created: -1,
        sent: 0,
        sentAt: minutesAgo(144),
        validFor: 21,
        views: 0,
        period: 'year',
        termMonths: 60,
        paymentsPerYear: 4,
        rentFreeMonths: 3,
        deposit: 61000,
        lines: [{ description: 'Annual rent for the warehouse and yard', detail: 'To be converted into 40 staff rooms at our cost', quantity: 1, rate: 1220000 }],
    },
    {
        number: 'QT-2026-0150',
        type: 'client',
        status: 'draft',
        title: 'Hotel staff housing near Dubai Marina',
        recipient: { name: 'Seabreeze Hospitality', contact: 'Rania Aziz', email: 'rania@seabreeze.example', phone: '+971 50 118 6620' },
        property: 'DIP Staff Residence',
        preparedBy: 'Sara Haddad',
        created: 0,
        validFor: 14,
        views: 0,
        period: 'month',
        termMonths: 12,
        paymentsPerYear: 4,
        deposit: 23400,
        lines: [{ description: 'Staff room, sleeps 4', detail: 'Furnished, with weekly linen change', quantity: 6, rate: 3900 }],
    },
    {
        number: 'QT-2026-0151',
        type: 'marketing',
        status: 'draft',
        title: 'New block open in Mussafah',
        recipient: { name: 'Logistics companies', contact: null, email: null },
        property: 'Mussafah Block C',
        preparedBy: 'Fatima Al Mansoori',
        created: 0,
        validFor: 30,
        audience: { sent: 0, opened: 0, clicked: 0, interested: 0, segments: ['Logistics'] },
        period: 'month',
        lines: [
            { description: 'Dormitory room, sleeps 8', detail: 'Brand-new block, opening next month', rate: 3500 },
            { description: 'Shared room, sleeps 4', detail: 'Brand-new block, opening next month', rate: 2700 },
        ],
    },
];

/**
 * A quotation's amount: the sum of its lines for each `period`, or for a
 * marketing offer its lowest rate ("from").
 */
export function quotationTotal(quotation) {
    if (quotation.type === 'marketing') {
        return Math.min(...quotation.lines.map((line) => Number(line.rate) || 0));
    }

    return quotation.lines.reduce((total, line) => total + (Number(line.quantity) || 0) * (Number(line.rate) || 0), 0);
}

/** A sample moment: a `[days from today, time]` pair, or one already worked out. */
const toMoment = (moment) => (Array.isArray(moment) ? momentFromToday(...moment) : (moment ?? null));

/** The sample quotations with their dates worked out from today, newest first. */
export const QUOTATIONS = quotations
    .map((quotation) => ({
        ...quotation,
        createdOn: dayFromToday(quotation.created),
        sentOn: quotation.sent === undefined ? null : dayFromToday(quotation.sent),
        sentAt: quotation.sentAt ?? (quotation.sent === undefined ? null : momentFromToday(quotation.sent, '08:00')),
        validUntil: dayFromToday((quotation.sent ?? quotation.created) + quotation.validFor),
        firstViewedAt: toMoment(quotation.firstViewed),
        lastViewedAt: toMoment(quotation.lastViewed),
        decidedAt: toMoment(quotation.decided),
        total: quotationTotal(quotation),
    }))
    .sort((a, b) => b.number.localeCompare(a.number));

export const findQuotation = (number) => QUOTATIONS.find((quotation) => quotation.number === number) ?? null;

/** What happened lately across all quotations, newest first. */
export const ACTIVITY = [
    { number: 'QT-2026-0145', kind: 'opened', who: '3 companies', at: minutesAgo(14) },
    { number: 'QT-2026-0148', kind: 'opened', who: 'Mohammed Saleh', at: minutesAgo(38) },
    { number: 'QT-2026-0147', kind: 'opened', who: 'Khalid Al Suwaidi', at: minutesAgo(131) },
    { number: 'QT-2026-0149', kind: 'sent', who: 'Al Noor Properties', at: minutesAgo(144) },
    { number: 'QT-2026-0146', kind: 'accepted', who: 'Priya Menon', at: momentFromToday(-1, '16:02') },
    { number: 'QT-2026-0143', kind: 'sent', who: 'Bluewave Logistics', at: momentFromToday(-1, '11:30') },
];

/** Companies a marketing offer can go to, with how many of each are on file. */
export const AUDIENCE_SEGMENTS = [
    { key: 'construction', label: 'Construction', count: 26 },
    { key: 'facilities', label: 'Facilities management', count: 22 },
    { key: 'logistics', label: 'Logistics', count: 17 },
    { key: 'hospitality', label: 'Hospitality', count: 14 },
    { key: 'oil_gas', label: 'Oil & gas', count: 9 },
    { key: 'retail', label: 'Retail', count: 12 },
];

/** Properties a quotation can offer rooms at. */
export const SAMPLE_PROPERTIES = ['Al Quoz Camp 2', 'Jebel Ali Camp', 'Mussafah Camp', 'Mussafah Block C', 'DIP Staff Residence'];
