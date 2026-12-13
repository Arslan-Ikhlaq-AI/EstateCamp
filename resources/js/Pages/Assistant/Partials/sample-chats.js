/**
 * Sample conversations for the Scout preview, used until Scout is connected
 * to the company's MCP server. They are what Scout would have answered, so
 * they are content, not interface text, and are not translated.
 *
 * A chat sits under `group` in the history (pinned chats sit above every
 * group). Scout's messages list the MCP `tools` it called and `blocks` of
 * answer: text (with **bold**), stats, a table, a chart, a list, or a
 * record it prepared or saved. `followUps` are suggested next questions.
 */
export const SAMPLE_CHATS = [
    {
        id: 'expiring',
        title: 'Client contracts ending in the next 60 days',
        group: 'today',
        pinned: true,
        messages: [
            { role: 'user', text: 'Which client contracts end in the next 60 days, and how much monthly rent do they cover?' },
            {
                role: 'assistant',
                tools: [
                    { name: 'contracts.search', summary: 'Searched client contracts ending in the next 60 days', ms: 420 },
                    { name: 'contracts.get', summary: 'Read 4 contracts with their rooms, rent and quotations', ms: 610 },
                ],
                blocks: [
                    {
                        type: 'text',
                        text: '**4 client contracts** end in the next 60 days. Together they bring in **AED 186,400 a month** and house **212 people**, about 18% of your monthly contract rent.',
                    },
                    {
                        type: 'stats',
                        items: [
                            { label: 'Contracts ending', value: '4' },
                            { label: 'Monthly rent at stake', value: 'AED 186,400' },
                            { label: 'People housed', value: '212' },
                        ],
                    },
                    {
                        type: 'table',
                        columns: [
                            { key: 'client', label: 'Client' },
                            { key: 'property', label: 'Property' },
                            { key: 'rooms', label: 'Rooms', align: 'end' },
                            { key: 'ends', label: 'Ends' },
                            { key: 'rent', label: 'Monthly rent', align: 'end' },
                            { key: 'renewal', label: 'Renewal' },
                        ],
                        rows: [
                            { client: 'Gulf Horizon Contracting', property: 'Al Quoz Camp 2', rooms: '15', ends: '18 Dec 2026', rent: 'AED 54,000', renewal: { label: 'Quotation accepted', tone: 'success' } },
                            { client: 'Falcon Ridge Engineering', property: 'Jebel Ali Camp', rooms: '12', ends: '31 Dec 2026', rent: 'AED 46,800', renewal: { label: 'No reply yet', tone: 'warning' } },
                            { client: 'Bluewave Logistics', property: 'Mussafah Camp', rooms: '9', ends: '14 Jan 2027', rent: 'AED 35,100', renewal: { label: 'Not started', tone: 'muted' } },
                            { client: 'Sandstone Facilities', property: 'DIP Staff Residence', rooms: '14', ends: '2 Feb 2027', rent: 'AED 50,500', renewal: { label: 'Not started', tone: 'muted' } },
                        ],
                    },
                    {
                        type: 'text',
                        text: 'Falcon Ridge hasn’t answered the renewal quotation sent on 24 November. Should I draft renewals for the two that haven’t started?',
                    },
                ],
            },
            { role: 'user', text: 'Renew Bluewave Logistics for 12 months at the same rate, starting 15 January.' },
            {
                role: 'assistant',
                tools: [
                    { name: 'contracts.get', summary: 'Read contract C-2026-0087 for Bluewave Logistics', ms: 280 },
                    { name: 'contracts.renew', summary: 'Prepared a 12-month renewal (not saved)', ms: 870 },
                ],
                blocks: [
                    { type: 'text', text: 'Here’s the renewal. I kept the 9 rooms and the rent, and split it into 4 cheques like the current contract. Check it before I save it.' },
                    {
                        type: 'record',
                        state: 'approved',
                        kind: 'contract',
                        title: 'Renewal of C-2026-0087',
                        subtitle: 'Bluewave Logistics · Mussafah Camp',
                        fields: [
                            ['Term', '15 Jan 2027 – 14 Jan 2028'],
                            ['Rooms', '9 dormitory rooms, sleeps 72'],
                            ['Monthly rent', 'AED 35,100'],
                            ['Payments', '4 cheques of AED 105,300'],
                            ['Deposit', 'Carried over, AED 35,100'],
                        ],
                    },
                ],
            },
            { role: 'user', text: 'Looks good, save it.' },
            {
                role: 'assistant',
                tools: [{ name: 'contracts.create', summary: 'Saved draft contract C-2027-0012', ms: 540 }],
                blocks: [
                    {
                        type: 'record',
                        state: 'saved',
                        kind: 'contract',
                        title: 'C-2027-0012 saved as a draft',
                        subtitle: 'Bluewave Logistics · Mussafah Camp · 12 months',
                        link: { label: 'Open contract', routeName: 'contracts.index' },
                    },
                    {
                        type: 'text',
                        text: 'Saved. It stays a **draft** until someone activates it, so nothing changes for Bluewave yet. The 4 cheques to collect from 15 January are on its schedule.',
                    },
                ],
                followUps: ['Send Bluewave the renewal quotation', 'Do the same for Sandstone Facilities', 'Remind Falcon Ridge about their quotation'],
            },
        ],
    },
    {
        id: 'collections',
        title: 'November rent collection',
        group: 'today',
        messages: [
            { role: 'user', text: 'How did rent collection go in November compared with the last few months?' },
            {
                role: 'assistant',
                tools: [
                    { name: 'payments.summary', summary: 'Added up payments received, June to November', ms: 730 },
                    { name: 'invoices.list', summary: 'Checked 38 November invoices', ms: 410 },
                ],
                blocks: [
                    {
                        type: 'text',
                        text: 'November was your **second-best month** this year. You collected **AED 655,200** of the AED 668,000 due, which is **98.1%**.',
                    },
                    {
                        type: 'chart',
                        title: 'Rent due and collected, in thousands of AED',
                        series: [
                            { key: 'due', label: 'Due', color: 'var(--chart-context)' },
                            { key: 'collected', label: 'Collected', color: 'var(--chart-1)' },
                        ],
                        data: [
                            { label: 'Jun', due: 612, collected: 571 },
                            { label: 'Jul', due: 618, collected: 590 },
                            { label: 'Aug', due: 640, collected: 618 },
                            { label: 'Sep', due: 655, collected: 631 },
                            { label: 'Oct', due: 661, collected: 642 },
                            { label: 'Nov', due: 668, collected: 655 },
                        ],
                    },
                    {
                        type: 'list',
                        items: [
                            'Collection has stayed above **95%** for four months in a row.',
                            '**AED 12,800** is still open from 2 clients: Crescent Builders (AED 8,400, 41 days late) and Oasis Marine (AED 4,400, 12 days late).',
                            'Camp bosses handed over **AED 38,600** in cash, all of it confirmed.',
                        ],
                    },
                ],
                followUps: ['Remind Crescent Builders', 'Break November down by property', 'Compare with November last year'],
            },
        ],
    },
    {
        id: 'empty-rooms',
        title: 'Empty rooms at Al Quoz Camp 2',
        group: 'yesterday',
        messages: [
            { role: 'user', text: 'Which rooms are empty at Al Quoz Camp 2?' },
            {
                role: 'assistant',
                tools: [{ name: 'rooms.availability', summary: 'Checked 64 rooms at Al Quoz Camp 2', ms: 330 }],
                blocks: [
                    { type: 'text', text: '**6 of 64 rooms** are empty at Al Quoz Camp 2, with space for **44 people**.' },
                    {
                        type: 'table',
                        columns: [
                            { key: 'room', label: 'Room' },
                            { key: 'floor', label: 'Floor' },
                            { key: 'sleeps', label: 'Sleeps', align: 'end' },
                            { key: 'since', label: 'Empty since' },
                            { key: 'rent', label: 'Asking rent', align: 'end' },
                        ],
                        rows: [
                            { room: 'A-012', floor: 'Ground', sleeps: '8', since: '1 Nov 2026', rent: 'AED 3,600' },
                            { room: 'A-019', floor: 'Ground', sleeps: '8', since: '16 Nov 2026', rent: 'AED 3,600' },
                            { room: 'B-104', floor: 'First', sleeps: '8', since: '20 Oct 2026', rent: 'AED 3,600' },
                            { room: 'B-117', floor: 'First', sleeps: '6', since: '28 Nov 2026', rent: 'AED 3,000' },
                            { room: 'C-203', floor: 'Second', sleeps: '8', since: '3 Dec 2026', rent: 'AED 3,600' },
                            { room: 'C-210', floor: 'Second', sleeps: '6', since: '5 Dec 2026', rent: 'AED 3,000' },
                        ],
                    },
                    { type: 'text', text: 'B-104 has an open air-conditioning job, so I would let the other five first.' },
                ],
                followUps: ['Make a quotation for these rooms', 'Who asked us for rooms recently?'],
            },
        ],
    },
    {
        id: 'cheques-week',
        title: 'Cheques due this week',
        group: 'yesterday',
        messages: [
            { role: 'user', text: 'Which cheques are due this week?' },
            {
                role: 'assistant',
                tools: [{ name: 'cheques.list', summary: 'Listed cheques dated in the next 7 days', ms: 380 }],
                blocks: [
                    {
                        type: 'text',
                        text: '**7 cheques** are dated this week: 5 to collect from clients (**AED 241,600**) and 2 to pay landlords (**AED 362,500**). None of them has bounced before.',
                    },
                ],
                followUps: ['Show them by camp', 'Which landlord cheques are next month?'],
            },
        ],
    },
    {
        id: 'new-property',
        title: 'Add Mussafah Block C as a property',
        group: 'week',
        messages: [
            { role: 'user', text: 'Add Mussafah Block C as a new property: 48 rooms over 3 floors, leased from Al Barsha Holdings.' },
            {
                role: 'assistant',
                tools: [
                    { name: 'landlords.search', summary: 'Found landlord Al Barsha Holdings', ms: 240 },
                    { name: 'properties.create', summary: 'Prepared the property with 48 rooms (not saved)', ms: 690 },
                ],
                blocks: [
                    { type: 'text', text: 'I set up **Mussafah Block C** with 16 rooms on each of 3 floors, numbered 101–116, 201–216 and 301–316. It’s waiting for your OK before I save it.' },
                    {
                        type: 'record',
                        state: 'pending',
                        kind: 'property',
                        title: 'Mussafah Block C',
                        subtitle: 'New leased property · Mussafah, Abu Dhabi',
                        fields: [
                            ['Landlord', 'Al Barsha Holdings'],
                            ['Rooms', '48 dormitory rooms on 3 floors'],
                            ['Numbering', '101–116, 201–216, 301–316'],
                            ['Head lease', 'Link to lease HL-2026-0031'],
                        ],
                    },
                ],
            },
        ],
    },
    {
        id: 'ac-jobs',
        title: 'Open air-conditioning jobs',
        group: 'week',
        messages: [
            { role: 'user', text: 'How many air-conditioning jobs are still open?' },
            {
                role: 'assistant',
                tools: [{ name: 'maintenance.search', summary: 'Searched open maintenance jobs in the AC category', ms: 310 }],
                blocks: [{ type: 'text', text: '**5 AC jobs** are open across 3 camps. The oldest, room B-104 at Al Quoz Camp 2, has waited **9 days**.' }],
            },
        ],
    },
    {
        id: 'landlord-proposal',
        title: 'Lease proposal for Building 4',
        group: 'week',
        messages: [
            { role: 'user', text: 'Draft a lease proposal for Building 4 in Al Quoz: 5 years at 1.45M a year.' },
            {
                role: 'assistant',
                tools: [{ name: 'quotations.create', summary: 'Prepared a lease proposal for Khalid Al Suwaidi (draft)', ms: 820 }],
                blocks: [{ type: 'text', text: 'The proposal is saved as a draft quotation, **QT-2026-0147**, with 4 cheques a year and 2 rent-free months for fit-out.' }],
            },
        ],
    },
    {
        id: 'occupancy-q3',
        title: 'Occupancy from July to September',
        group: 'earlier',
        messages: [
            { role: 'user', text: 'How did occupancy change between July and September?' },
            {
                role: 'assistant',
                tools: [{ name: 'reports.occupancy', summary: 'Ran the occupancy report for July to September', ms: 560 }],
                blocks: [{ type: 'text', text: 'Occupancy rose from **86%** to **92%**. Mussafah Camp gained most, filling 11 rooms.' }],
            },
        ],
    },
    {
        id: 'payroll-october',
        title: 'Payroll summary for October',
        group: 'earlier',
        messages: [
            { role: 'user', text: 'Summarise October payroll.' },
            {
                role: 'assistant',
                tools: [{ name: 'payroll.summary', summary: 'Read October payroll for 46 staff', ms: 470 }],
                blocks: [{ type: 'text', text: 'October payroll was **AED 182,300** for 46 staff. 3 people had unpaid leave, which took **AED 4,150** off.' }],
            },
        ],
    },
];

/** The four starting points offered on a new chat; `chat` opens the sample conversation that answers it. */
export const STARTERS = [
    { key: 'ask', chat: 'empty-rooms' },
    { key: 'create', chat: 'expiring' },
    { key: 'analyse', chat: 'collections' },
    { key: 'remind', chat: 'cheques-week' },
];

/**
 * What Scout can do through the company's MCP server, by area. A `write`
 * tool changes records, so Scout asks before it runs one.
 */
export const MCP_TOOLS = [
    {
        area: 'properties',
        tools: [
            { name: 'properties.search', access: 'read' },
            { name: 'properties.create', access: 'write' },
            { name: 'rooms.availability', access: 'read' },
        ],
    },
    {
        area: 'contracts',
        tools: [
            { name: 'contracts.search', access: 'read' },
            { name: 'contracts.create', access: 'write' },
            { name: 'contracts.renew', access: 'write' },
            { name: 'contracts.terminate', access: 'write' },
        ],
    },
    {
        area: 'money',
        tools: [
            { name: 'payments.record', access: 'write' },
            { name: 'payments.summary', access: 'read' },
            { name: 'cheques.list', access: 'read' },
            { name: 'invoices.list', access: 'read' },
        ],
    },
    {
        area: 'maintenance',
        tools: [
            { name: 'maintenance.search', access: 'read' },
            { name: 'maintenance.create', access: 'write' },
        ],
    },
    {
        area: 'quotations',
        tools: [
            { name: 'quotations.create', access: 'write' },
            { name: 'quotations.status', access: 'read' },
        ],
    },
    {
        area: 'reports',
        tools: [
            { name: 'reports.occupancy', access: 'read' },
            { name: 'reports.income', access: 'read' },
            { name: 'reports.receivables', access: 'read' },
        ],
    },
];
