import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FieldDescription, FieldError, FieldLegend, FieldSet } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Building2Icon, SearchIcon } from 'lucide-react';
import { useMemo, useState } from 'react';

// Past this many properties, a search box helps find one.
const SEARCH_FROM = 12;

const matchesProperty = (property, query) => `${property.name} ${property.code ?? ''}`.toLowerCase().includes(query.trim().toLowerCase());

/**
 * The properties an area manager or camp boss looks after: one box per
 * property, ticked one by one, with All and None, and a search box when the
 * company has many. The list scrolls, so it holds any number of properties.
 */
export default function PropertyMultiSelect({ id, label, description, properties, value, disabled, error, onChange }) {
    const { t, formatNumber } = useTranslation();
    const [query, setQuery] = useState('');
    const chosen = useMemo(() => new Set(value), [value]);
    const shown = query.trim() === '' ? properties : properties.filter((property) => matchesProperty(property, query));

    const toggle = (propertyId, checked) => onChange(checked ? [...value.filter((current) => current !== propertyId), propertyId] : value.filter((current) => current !== propertyId));

    return (
        <FieldSet data-invalid={error ? true : undefined} className="gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <FieldLegend variant="label" className="mb-0">
                    {label}
                </FieldLegend>
                {properties.length > 0 && (
                    <span className="text-xs text-muted-foreground tabular-nums">
                        {t('permissions.user.campsSelected', { count: formatNumber(value.length), total: formatNumber(properties.length) })}
                    </span>
                )}
                {properties.length > 1 && !disabled && (
                    <span className="ms-auto flex gap-1">
                        <Button type="button" variant="ghost" size="sm" onClick={() => onChange(properties.map((property) => property.id))}>
                            {t('permissions.user.all')}
                        </Button>
                        <Button type="button" variant="ghost" size="sm" onClick={() => onChange([])}>
                            {t('permissions.user.none')}
                        </Button>
                    </span>
                )}
            </div>

            {properties.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('permissions.user.noProperties')}</p>
            ) : (
                <>
                    {properties.length > SEARCH_FROM && (
                        <div className="relative">
                            <SearchIcon className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                id={`${id}-search`}
                                type="search"
                                value={query}
                                onChange={(event) => setQuery(event.target.value)}
                                placeholder={t('permissions.addUser.propertiesPlaceholder')}
                                aria-label={t('permissions.addUser.propertiesPlaceholder')}
                                className="ps-9"
                            />
                        </div>
                    )}

                    {shown.length === 0 ? (
                        <p className="rounded-xl bg-muted/40 px-4 py-6 text-center text-sm text-muted-foreground">{t('finance.overview.property.empty')}</p>
                    ) : (
                        <div className="grid max-h-[28rem] gap-2.5 overflow-y-auto p-0.5 sm:grid-cols-2 2xl:grid-cols-3">
                            {shown.map((property) => {
                                const boxId = `${id}-${property.id}`;
                                const isChosen = chosen.has(property.id);

                                return (
                                    <label
                                        key={property.id}
                                        htmlFor={boxId}
                                        className={cn(
                                            'flex min-w-0 items-center gap-3 rounded-xl p-3 ring-1 ring-foreground/10 transition-colors select-none',
                                            isChosen && 'bg-brand-cyan/[0.07] ring-2 ring-brand-cyan/50',
                                            disabled ? 'cursor-default opacity-70' : 'cursor-pointer hover:bg-muted/50',
                                            error && !isChosen && 'ring-destructive/40',
                                        )}
                                    >
                                        <Checkbox id={boxId} checked={isChosen} disabled={disabled} onCheckedChange={(checked) => toggle(property.id, Boolean(checked))} />
                                        <span
                                            className={cn(
                                                'flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors',
                                                isChosen ? 'bg-linear-to-br from-brand-cyan to-brand-navy text-white' : 'bg-muted text-muted-foreground',
                                            )}
                                        >
                                            <Building2Icon className="size-4" />
                                        </span>
                                        <span className="flex min-w-0 flex-col">
                                            <span dir="auto" className="truncate text-sm font-medium">
                                                {property.name}
                                            </span>
                                            {property.code && <span className="truncate text-xs text-muted-foreground">{property.code}</span>}
                                        </span>
                                    </label>
                                );
                            })}
                        </div>
                    )}
                </>
            )}

            {description && !error && <FieldDescription>{description}</FieldDescription>}
            <FieldError>{error}</FieldError>
        </FieldSet>
    );
}
