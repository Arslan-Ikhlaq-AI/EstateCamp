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
            <div className="flex flex-col gap-2.5 px-4 pb-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
                <ToggleGroup
                    spacing={0.5}
                    value={[filter]}
                    onValueChange={([value]) => value && setFilter(value)}
                    aria-label={t('propertyPayments.cheques.filter')}
                    className="max-w-full overflow-x-auto rounded-lg bg-muted p-0.5"
                >
                    {filters.map(({ key, count }) => (
                        <ToggleGroupItem
                            key={key}
                            value={key}
                            size="sm"
                            className={cn(
                                'h-7 min-w-0 gap-1.5 rounded-md px-2.5 text-[0.8125rem] text-muted-foreground hover:bg-card/70 aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-xs',
                                key === 'overdue' && 'text-destructive aria-pressed:text-destructive',
                            )}
                        >
                            {key === 'all' ? t('propertyPayments.cheques.all') : t(`propertyPayments.cheques.${GROUP_LABELS[direction]}.${key}`)}
                            <span className={cn('text-xs tabular-nums', count === 0 ? 'opacity-50' : 'opacity-80')}>{formatNumber(count)}</span>
                        </ToggleGroupItem>
                    ))}
                </ToggleGroup>
                <ListSearch
                    id={searchId}
                    value={search}
                    onChange={setSearch}
                    placeholder={t('propertyPayments.cheques.search')}
                    label={t('propertyPayments.cheques.searchLabel')}
                    className="h-8 w-full text-[0.8125rem] sm:w-80"
                />
            </div>

            <div className="border-t">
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
