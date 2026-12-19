import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList, useComboboxAnchor } from '@/components/ui/combobox';
import { InputGroupAddon } from '@/components/ui/input-group';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Building2Icon } from 'lucide-react';
import { useMemo } from 'react';

// Matches what was typed against a property's name or code, ignoring case.
const matchesProperty = (option, query) => `${option.label} ${option.code ?? ''}`.toLowerCase().includes(query.trim().toLowerCase());

/**
 * Which property a page covers: all of them, or one. The field shows the
 * choice and is typed into to search, over a list that scrolls, so it holds
 * any number of properties. `chosen` and what `onChange` gets are a
 * property's id as a string, or '' for all of them. `labels` (`all`, `label`,
 * `search`, `empty`) renames it for another kind of place, such as where staff work.
 * `small` is the size of a filter on a card, and `isMarked` says when the field
 * stands out, by default when a property is chosen.
 */
export default function PropertyFilter({ properties, chosen, onChange, labels, small = false, isMarked = Boolean(chosen) }) {
    const { t } = useTranslation();
    const allProperties = labels?.all ?? t('finance.overview.property.all');
    const options = useMemo(
        () => [{ value: '', label: allProperties }, ...properties.map((property) => ({ value: String(property.id), label: property.name, code: property.code }))],
        [properties, allProperties],
    );
    // The list opens under the whole field, not under its chevron button.
    const anchor = useComboboxAnchor();

    return (
        <Combobox
            items={options}
            value={options.find((option) => option.value === chosen) ?? options[0]}
            onValueChange={(option) => option && onChange(option.value)}
            itemToStringLabel={(option) => option.label}
            isItemEqualToValue={(option, current) => option.value === current.value}
            filter={matchesProperty}
            autoHighlight
        >
            <div ref={anchor} className={small ? 'min-w-32 flex-1 sm:w-44 sm:flex-none 2xl:w-56' : 'w-full sm:w-auto'}>
                <ComboboxInput
                    placeholder={labels?.search ?? t('finance.overview.property.search')}
                    aria-label={labels?.label ?? t('finance.overview.property.label')}
                    className={cn('w-full', small ? 'h-8 rounded-lg' : 'sm:w-64', isMarked && 'border-brand-cyan/40 bg-brand-cyan/[0.06]')}
                    inputClassName={cn('font-medium', small && 'text-[0.8125rem] md:text-[0.8125rem]')}
                    onClick={(event) => event.currentTarget.select()}
                >
                    <InputGroupAddon>
                        <Building2Icon className={cn(isMarked && 'text-brand-cyan', small && 'size-3.5')} />
                    </InputGroupAddon>
                </ComboboxInput>
            </div>
            <ComboboxContent anchor={anchor} className="w-80">
                <ComboboxEmpty>{labels?.empty ?? t('finance.overview.property.empty')}</ComboboxEmpty>
                <ComboboxList>
                    {(option) => (
                        <ComboboxItem key={option.value} value={option}>
                            <span dir="auto" className="min-w-0 flex-1 truncate">
                                {option.label}
                            </span>
                            {option.code && <span className="shrink-0 text-xs text-muted-foreground">{option.code}</span>}
                        </ComboboxItem>
                    )}
                </ComboboxList>
            </ComboboxContent>
        </Combobox>
    );
}
