/**
 * Sample people and conversations for the team chat preview, used until chat
 * has a backend. `from: 'me'` is the signed-in user. A message's `day` counts
 * back from today (0 today, -1 yesterday), so the sample always reads as recent;
 * `lastSeen` is in minutes. Names, roles and messages are sample content, not
 * interface text, so they are not translated.
 */
export const TEAM = [
    { id: 'fatima', name: 'Fatima Al Mansoori', role: 'Office admin', presence: 'online', tone: 0 },
    { id: 'rashid', name: 'Rashid Khan', role: 'Area manager', presence: 'online', tone: 1 },
    { id: 'aisha', name: 'Aisha Rahman', role: 'Accounts', presence: 'online', tone: 2 },
    { id: 'vikram', name: 'Vikram Nair', role: 'Maintenance lead', presence: 'online', tone: 3 },
    { id: 'joseph', name: 'Joseph Mathew', role: 'Camp boss · Al Quoz Camp 2', presence: 'away', tone: 4 },
    { id: 'imran', name: 'Imran Siddiqui', role: 'Camp boss · Jebel Ali Camp', presence: 'offline', lastSeen: 120, tone: 5 },
    { id: 'sara', name: 'Sara Haddad', role: 'Leasing', presence: 'offline', lastSeen: 1500, tone: 1 },
    { id: 'omar', name: 'Omar Farouk', role: 'Area manager', presence: 'offline', lastSeen: 4320, tone: 3 },
];

/** Everyone at the company, for the room's member count. */
export const COMPANY_SIZE = 24;

export const CONVERSATIONS = [
    {
        id: 'company',
        kind: 'room',
        unread: 3,
        typing: 'fatima',
        messages: [
            {
                id: 'c1',
                from: 'rashid',
                day: -1,
                time: '17:42',
                text: 'Fire safety inspection at Jebel Ali Camp passed today. The certificate is in the AMC documents.',
                reactions: [{ emoji: '👏', count: 5 }],
            },
            { id: 'c2', from: 'me', day: -1, time: '17:50', text: 'Great work, everyone. Let’s keep the same standard at Al Quoz.', status: 'read' },
            {
                id: 'c3',
                from: 'aisha',
                day: 0,
                time: '08:05',
                text: 'Reminder: December rent cheques from Gulf Horizon are due on the 10th. Please collect them at the camp office.',
            },
            {
                id: 'c4',
                from: 'vikram',
                day: 0,
                time: '09:12',
                text: 'Water tank cleaning at Al Quoz Camp 2 has moved to Thursday, 7am.',
                attachment: { name: 'Tank-cleaning-schedule.pdf', size: '248 KB', kind: 'pdf' },
            },
            { id: 'c5', from: 'joseph', day: 0, time: '09:31', text: 'Noted 👍 I’ll tell the residents tonight.', reactions: [{ emoji: '🙏', count: 2 }] },
        ],
    },
    {
        id: 'fatima',
        kind: 'direct',
        memberId: 'fatima',
        unread: 2,
        messages: [
            { id: 'f1', from: 'me', day: -1, time: '16:20', text: 'Did the landlord of Building 4 open our lease proposal?', status: 'read' },
            { id: 'f2', from: 'fatima', day: 0, time: '10:02', text: 'Yes! He opened it three times this morning and replied by email.' },
            { id: 'f3', from: 'fatima', day: 0, time: '10:03', text: 'He accepts 1.45M a year but wants 4 cheques instead of 6. OK to agree?' },
        ],
    },
    {
        id: 'joseph',
        kind: 'direct',
        memberId: 'joseph',
        unread: 1,
        messages: [
            { id: 'j1', from: 'joseph', day: 0, time: '07:48', text: 'Good morning. The AC in room B-104 is not cooling, the residents complained.' },
            { id: 'j2', from: 'joseph', day: 0, time: '07:49', text: 'Photo attached.', attachment: { name: 'IMG_2041.jpg', size: '1.2 MB', kind: 'image' } },
        ],
    },
    {
        id: 'aisha',
        kind: 'direct',
        memberId: 'aisha',
        messages: [
            { id: 'a1', from: 'me', day: -1, time: '15:10', text: 'Can you send me the receivables for November?', status: 'read' },
            {
                id: 'a2',
                from: 'aisha',
                day: -1,
                time: '15:26',
                text: 'Here you go. Two clients are past 60 days.',
                attachment: { name: 'Receivables-November.xlsx', size: '86 KB', kind: 'sheet' },
            },
            { id: 'a3', from: 'me', day: -1, time: '15:30', text: 'Thanks, Aisha 🙏', status: 'read' },
        ],
    },
    {
        id: 'rashid',
        kind: 'direct',
        memberId: 'rashid',
        messages: [
            { id: 'r1', from: 'rashid', day: -2, time: '11:20', text: 'Occupancy at Mussafah is 94% now. We may need the second block sooner than planned.' },
            { id: 'r2', from: 'me', day: -2, time: '11:35', text: 'Let’s go through the numbers on Sunday.', status: 'read' },
        ],
    },
    {
        id: 'vikram',
        kind: 'direct',
        memberId: 'vikram',
        messages: [{ id: 'v1', from: 'me', day: -3, time: '16:00', text: 'Please share the pest control report when it’s ready.', status: 'delivered' }],
    },
];
