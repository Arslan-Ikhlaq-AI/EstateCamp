import ChequeSchedule from '@/Components/ChequeSchedule';
import { ListSearch } from '@/Components/ListToolbar';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { ScrollTextIcon } from 'lucide-react';
import { useState } from 'react';

/**
 * The cheques by status. Coming in: not collected, collected, submitted
 * (at the bank), approved, bounced and cancelled. Going out: not written,
 * issued, cashed, bounced and cancelled.
 */
const GROUPS = {
    received: {
        pending: ['pending'],
        received: ['received'],
        deposited: ['deposited'],
        cleared: ['cleared'],
        bounced: ['bounced'],
        cancelled: ['cancelled', 'returned'],
    },
    issued: {
        pending: ['pending'],
        issued: ['issued'],
        cleared: ['cleared'],
        bounced: ['bounced'],
        cancelled: ['cancelled', 'returned'],
    },
};

const GROUP_LABELS = { received: 'groups', issued: 'groupsOut' };

/**
 * Each filter in the colour of the stage it picks: a dot while it waits,
 * filled with that colour once chosen.
 */
const FILTER_TONES = {
    all: {
        dot: 'bg-brand-royal dark:bg-brand-cyan',
        active: 'aria-pressed:bg-brand-royal aria-pressed:shadow-brand-royal/30 aria-pressed:hover:bg-brand-royal dark:aria-pressed:bg-brand-blue',
    },
    overdue: { dot: 'bg-red-500', active: 'aria-pressed:bg-red-600 aria-pressed:shadow-red-600/30 aria-pressed:hover:bg-red-600 dark:aria-pressed:bg-red-600' },
    pending: { dot: 'bg-slate-400', active: 'aria-pressed:bg-slate-600 aria-pressed:shadow-slate-600/30 aria-pressed:hover:bg-slate-600 dark:aria-pressed:bg-slate-600' },
    received: { dot: 'bg-sky-500', active: 'aria-pressed:bg-sky-600 aria-pressed:shadow-sky-600/30 aria-pressed:hover:bg-sky-600 dark:aria-pressed:bg-sky-600' },
    issued: { dot: 'bg-sky-500', active: 'aria-pressed:bg-sky-600 aria-pressed:shadow-sky-600/30 aria-pressed:hover:bg-sky-600 dark:aria-pressed:bg-sky-600' },
    deposited: { dot: 'bg-violet-500', active: 'aria-pressed:bg-violet-600 aria-pressed:shadow-violet-600/30 aria-pressed:hover:bg-violet-600 dark:aria-pressed:bg-violet-600' },
    cleared: { dot: 'bg-emerald-500', active: 'aria-pressed:bg-emerald-600 aria-pressed:shadow-emerald-600/30 aria-pressed:hover:bg-emerald-600 dark:aria-pressed:bg-emerald-600' },
    bounced: { dot: 'bg-red-500', active: 'aria-pressed:bg-red-600 aria-pressed:shadow-red-600/30 aria-pressed:hover:bg-red-600 dark:aria-pressed:bg-red-600' },
    cancelled: { dot: 'bg-slate-300', active: 'aria-pressed:bg-slate-500 aria-pressed:shadow-slate-500/30 aria-pressed:hover:bg-slate-500 dark:aria-pressed:bg-slate-500' },
};

const matchesSearch = (cheque, needle) =>
    [cheque.party?.name, cheque.agreement?.number, cheque.chequeNumber, cheque.bankName].some((value) => value?.toLowerCase().includes(needle));

/**
 * The cheques of one part of the payments in, dated in the period or
 * earlier and still to deal with, filtered by where they stand and
 * searched, laid out like a spreadsheet with a total underneath. A
 * cheque's status is changed in place, one at a time or
 * several ticked together; an approved cheque counts as paid on the bill.
 * `empty` is what to say when there are none; `readOnly` only shows them.
 * `direction="issued"` lists cheques the company pays, by their own stages.
 */
export default function IncomingCheques({ cheques, statuses, banks, currency, searchId, empty, readOnly = false, direction = 'received' }) {
    const { t, formatNumber } = useTranslation();
    const groups = GROUPS[direction];
    const inGroup = (cheque, group) => groups[group].includes(cheque.status);
    const matchesFilter = (cheque, filter) => filter === 'all' || (filter === 'overdue' ? cheque.isOverdue : inGroup(cheque, filter));
    const [filter, setFilter] = useState('all');
    const [search, setSearch] = useState('');

    if (cheques.length === 0) {
        return (
            <Empty className="py-8 md:py-10">
                <EmptyHeader>
                    <EmptyMedia variant="icon">
                        <ScrollTextIcon />
                    </EmptyMedia>
                    <EmptyTitle>{empty.title}</EmptyTitle>
                    <EmptyDescription>{empty.description}</EmptyDescription>
                </EmptyHeader>
            </Empty>
        );
    }

    const needle = search.trim().toLowerCase();
    const visible = cheques.filter((cheque) => matchesFilter(cheque, filter) && (needle === '' || matchesSearch(cheque, needle)));
    const overdue = cheques.filter((cheque) => cheque.isOverdue).length;
    const filters = [
        { key: 'all', count: cheques.length },
        ...(overdue > 0 ? [{ key: 'overdue', count: overdue }] : []),
        ...Object.keys(groups).map((key) => ({ key, count: cheques.filter((cheque) => inGroup(cheque, key)).length })),
    ];

    return (
        <div className="flex flex-col">
            <div className="flex flex-col gap-2.5 px-4 pb-3.5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
                <ToggleGroup
                    spacing={1}
                    value={[filter]}
                    onValueChange={([value]) => value && setFilter(value)}
                    aria-label={t('propertyPayments.cheques.filter')}
                    className="max-w-full flex-wrap"
                >
                    {filters.map(({ key, count }) => {
                        const tone = FILTER_TONES[key];

                        return (
                            <ToggleGroupItem
                                key={key}
                                value={key}
                                size="sm"
                                className={cn(
                                    'group/filter h-9 min-w-0 gap-2 rounded-full bg-card px-3.5 text-[0.875rem] font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 hover:text-heading dark:bg-white/5 dark:text-muted-foreground dark:ring-white/10',
                                    'aria-pressed:text-white aria-pressed:shadow-md aria-pressed:ring-transparent aria-pressed:hover:text-white dark:aria-pressed:text-white',
                                    tone.active,
                                    key === 'overdue' && 'text-red-600 ring-red-200 dark:text-red-300',
                                )}
                            >
                                <span aria-hidden="true" className={cn('size-2 rounded-full group-aria-pressed/filter:bg-white', tone.dot)} />
                                {key === 'all' ? t('propertyPayments.cheques.all') : t(`propertyPayments.cheques.${GROUP_LABELS[direction]}.${key}`)}
                                <span
                                    className={cn(
                                        'rounded-full bg-slate-100 px-1.5 text-xs leading-5 font-bold tabular-nums group-aria-pressed/filter:bg-white/25 group-aria-pressed/filter:text-white dark:bg-white/10',
                                        count === 0 && 'opacity-50',
                                    )}
                                >
                                    {formatNumber(count)}
                                </span>
                            </ToggleGroupItem>
                        );
                    })}
                </ToggleGroup>
                <ListSearch
                    id={searchId}
                    value={search}
                    onChange={setSearch}
                    placeholder={t('propertyPayments.cheques.search')}
                    label={t('propertyPayments.cheques.searchLabel')}
                    className="h-9 w-full rounded-full text-[0.875rem] sm:w-80"
                />
            </div>

            <div className="border-t border-slate-200/70 dark:border-white/10">
                {visible.length === 0 ? (
                    <p className="px-4 py-10 text-center text-sm text-muted-foreground">{t('propertyPayments.cheques.noMatches')}</p>
                ) : (
                    <ChequeSchedule
                        cheques={visible}
                        currency={currency}
                        statuses={statuses}
                        banks={banks}
                        showParty
                        selectable
                        quickSettle
                        readOnly={readOnly}
                        variant="sheet"
                    />
                )}
            </div>
        </div>
    );
}
