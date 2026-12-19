import {
    Building2Icon,
    ChartColumnIcon,
    CircleHelpIcon,
    CompassIcon,
    CreditCardIcon,
    FileSignatureIcon,
    GaugeIcon,
    KeySquareIcon,
    LandmarkIcon,
    LightbulbIcon,
    MessageCircleIcon,
    ReceiptTextIcon,
    ScrollTextIcon,
    SettingsIcon,
    ShieldIcon,
    SirenIcon,
    UserRoundIcon,
    UsersIcon,
    WalletIcon,
    WrenchIcon,
} from 'lucide-react';

/** The parts the help guides are grouped in, in menu order, with their icons. */
export const GUIDE_SECTIONS = {
    start: CompassIcon,
    overview: GaugeIcon,
    properties: Building2Icon,
    landlords: LandmarkIcon,
    tenants: KeySquareIcon,
    contracts: FileSignatureIcon,
    payments: WalletIcon,
    extra: ReceiptTextIcon,
    staff: UsersIcon,
    quotations: ScrollTextIcon,
    work: WrenchIcon,
    reports: ChartColumnIcon,
    configuration: SettingsIcon,
    account: UserRoundIcon,
    platform: ShieldIcon,
};

/**
 * The website's colours, each as a flat wash behind a picture (`wash`), a
 * solid mark with its icon (`solid`) and a colour for text and small icons
 * (`ink`). Gold carries navy, as white does not read on it.
 */
const TONES = {
    blue: { wash: 'bg-[#e4ebfc] dark:bg-blue-400/15', solid: 'bg-brand-blue text-white', ink: 'text-brand-blue dark:text-blue-300' },
    sky: { wash: 'bg-[#dbf1f9] dark:bg-cyan-400/15', solid: 'bg-[#0f86b5] text-white', ink: 'text-[#0b72a8] dark:text-cyan-300' },
    gold: { wash: 'bg-[#fdf2d5] dark:bg-amber-300/15', solid: 'bg-gold text-brand-navy', ink: 'text-[#8a5a00] dark:text-amber-300' },
    violet: { wash: 'bg-[#ebe8f8] dark:bg-violet-400/15', solid: 'bg-[#6652b5] text-white', ink: 'text-[#57459f] dark:text-violet-300' },
    green: { wash: 'bg-[#dcf2e6] dark:bg-emerald-400/15', solid: 'bg-[#178a5e] text-white', ink: 'text-[#13734e] dark:text-emerald-300' },
    rose: { wash: 'bg-[#fceee8] dark:bg-rose-400/15', solid: 'bg-[#c9543f] text-white', ink: 'text-[#ab4130] dark:text-rose-300' },
    slate: { wash: 'bg-[#e6eaf1] dark:bg-slate-300/10', solid: 'bg-slate-600 text-white', ink: 'text-slate-600 dark:text-slate-300' },
};

/** The colour each part of the help keeps everywhere: its name, its videos, its documents and its guides. */
export const GUIDE_TONES = {
    start: TONES.gold,
    overview: TONES.green,
    properties: TONES.blue,
    landlords: TONES.gold,
    tenants: TONES.violet,
    contracts: TONES.sky,
    payments: TONES.green,
    extra: TONES.gold,
    staff: TONES.violet,
    quotations: TONES.sky,
    work: TONES.rose,
    reports: TONES.green,
    configuration: TONES.slate,
    account: TONES.blue,
    platform: TONES.sky,
};

/** What a support ticket can be about, with each one's icon. */
export const TICKET_CATEGORIES = {
    problem: SirenIcon,
    question: CircleHelpIcon,
    billing: CreditCardIcon,
    idea: LightbulbIcon,
    other: MessageCircleIcon,
};

/** The colour of each thing a ticket can be about. */
export const TICKET_TONES = {
    problem: TONES.rose,
    question: TONES.blue,
    billing: TONES.green,
    idea: TONES.gold,
    other: TONES.violet,
};

export const TICKET_STATUS_BADGES = { open: 'warning', answered: 'info', resolved: 'success' };

/**
 * A guide's wording (`{ en, ar }`) in the language shown.
 *
 * @param {{ en: string, ar?: string } | null | undefined} words
 * @param {string} locale
 */
export const inLanguage = (words, locale) => words?.[locale] ?? words?.en ?? '';

/**
 * A video's length as 1:05.
 *
 * @param {number} seconds
 */
export const formatLength = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;

/**
 * A guide file's address that saves it to the device instead of opening it.
 *
 * @param {string} link
 */
export const downloadLink = (link) => `${link}${link.includes('?') ? '&' : '?'}download=1`;
