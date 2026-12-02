import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList, useComboboxAnchor } from '@/components/ui/combobox';
import { InputGroupAddon } from '@/components/ui/input-group';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { FileSignatureIcon, KeyRoundIcon, UserRoundXIcon } from 'lucide-react';
import { useMemo } from 'react';

export const AGREEMENT_ICONS = { contract: FileSignatureIcon, rental: KeyRoundIcon, none: UserRoundXIcon };

const NONE = 'none';

// Matches what was typed against an agreement's number, client or property, ignoring case.
const matchesAgreement = (option, query) => `${option.number} ${option.client ?? ''} ${option.properties.join(' ')}`.toLowerCase().includes(query.trim().toLowerCase());

/**
 * How full an agreement is, as one short line: "3 of 16 people · 13 places
 * left", or "Full" when nobody else fits.
 */
export function useAgreementPlaces() {
    const { t, formatNumber } = useTranslation();

    return (option, { isCurrent = false } = {}) => {
        const left = Math.max(0, option.people - option.placed);

        if (left === 0 && !isCurrent) {
            return t('leasing.occupants.picker.full', { people: formatNumber(option.people) });
        }

        return [t('leasing.occupants.picker.placed', { placed: formatNumber(option.placed), people: formatNumber(option.people) }), t('leasing.occupants.picker.left', { count: left })].join(' · ');
    };
}

/**
 * A field to type a running client contract or short-term rental into,
 * each shown with its client, property and how many of its people are
 * added by name. A full one can't be chosen, unless it is `current` (the
 * one the person is on already). With `allowNone` the first choice is
 * "Not on a contract" (chosen as null).
 *
 * @param {{ id?: string, agreements: Array<{ value: string, kind: string, number: string, client: ?string, properties: string[], people: number, placed: number }>, value: ?string, onChange: (value: ?string) => void, current?: ?string, allowNone?: boolean, invalid?: boolean }} props
 */
export default function AgreementPicker({ id = 'agreement', agreements, value, onChange, current = null, allowNone = false, invalid = false }) {
    const { t } = useTranslation();
    const places = useAgreementPlaces();
    const anchor = useComboboxAnchor();
    const options = useMemo(() => {
        const list = agreements.map((option) => ({ ...option, isFull: option.placed >= option.people && option.value !== current }));

        return allowNone ? [{ value: NONE, kind: 'none', number: t('leasing.occupants.agreements.none'), client: null, properties: [] }, ...list] : list;
    }, [agreements, current, allowNone, t]);
    const chosen = options.find((option) => option.value === (value ?? (allowNone ? NONE : null))) ?? null;
    const ChosenIcon = AGREEMENT_ICONS[chosen?.kind ?? 'contract'];

    return (
        <Combobox
            items={options}
            value={chosen}
            onValueChange={(option) => onChange(option && option.value !== NONE ? option.value : null)}
            itemToStringLabel={(option) => (option.client ? `${option.number} · ${option.client}` : option.number)}
            isItemEqualToValue={(option, chosenOption) => option.value === chosenOption.value}
            filter={matchesAgreement}
            autoHighlight
        >
            <div ref={anchor} className="w-full">
                <ComboboxInput
                    id={id}
                    placeholder={t('leasing.occupants.picker.search')}
                    className="w-full"
                    aria-invalid={invalid}
                    onClick={(event) => event.currentTarget.select()}
                >
                    <InputGroupAddon>
                        <ChosenIcon />
                    </InputGroupAddon>
                </ComboboxInput>
            </div>
            <ComboboxContent anchor={anchor}>
                <ComboboxEmpty>{t('leasing.occupants.picker.empty')}</ComboboxEmpty>
                <ComboboxList>
                    {(option) => {
                        const Icon = AGREEMENT_ICONS[option.kind];

                        return (
                            <ComboboxItem key={option.value} value={option} disabled={option.isFull} className="items-start py-2">
                                <Icon className={cn('mt-0.5', option.kind === 'none' ? 'text-muted-foreground' : 'text-brand-ink')} />
                                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                                    <span className="truncate font-medium">
                                        {option.number}
                                        {option.client && (
                                            <span className="font-normal text-muted-foreground" dir="auto">
                                                {' · '}
                                                {option.client}
                                            </span>
                                        )}
                                    </span>
                                    {option.kind !== 'none' && (
                                        <span className={cn('truncate text-xs', option.isFull ? 'text-warning' : 'text-muted-foreground')} dir="auto">
                                            {[option.properties.join(', '), places(option, { isCurrent: option.value === current })].filter(Boolean).join(' · ')}
                                        </span>
                                    )}
                                </span>
                            </ComboboxItem>
                        );
                    }}
                </ComboboxList>
            </ComboboxContent>
        </Combobox>
    );
}
