import { TextareaField } from '@/Components/FormFields';
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList, useComboboxAnchor } from '@/components/ui/combobox';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { COUNTRY_KEYWORDS } from '@/lib/onboarding';
import { citySuggestions, countryNameIn, countryOfCity, flagOf, placeKey } from '@/lib/places';
import { cn } from '@/lib/utils';
import { Building2Icon, CheckIcon, GlobeIcon } from 'lucide-react';
import { useMemo, useState } from 'react';

// Matches what was typed against a country's name in either language, its code and other names.
const matchesCountry = (item, query) => item.search.includes(query.trim().toLowerCase());

/**
 * The country, picked by name from a list that is typed into to search. Its
 * flag shows in the field; the two-letter code is kept out of sight.
 */
function CountryField({ value, onChange, countries, error, description }) {
    const { t, locale } = useTranslation();
    const intl = LOCALES[locale].intl;
    const items = useMemo(
        () =>
            countries
                .map((code) => {
                    const label = countryNameIn(code, intl);

                    return {
                        value: code,
                        label,
                        flag: flagOf(code),
                        search: [label, countryNameIn(code, 'en'), code, COUNTRY_KEYWORDS[code]].filter(Boolean).join(' ').toLowerCase(),
                    };
                })
                .sort((first, second) => first.label.localeCompare(second.label, intl)),
        [countries, intl],
    );
    const selected = items.find((item) => item.value === value) ?? null;
    // The list opens under the whole field, not under its chevron button.
    const anchor = useComboboxAnchor();

    return (
        <Field data-invalid={error ? true : undefined}>
            <FieldLabel htmlFor="country_code">{t('propertyForm.fields.country')}</FieldLabel>
            <Combobox
                items={items}
                value={selected}
                // Clearing the text fires this with null; the country stays until another is picked.
                onValueChange={(item) => item && onChange(item.value)}
                itemToStringLabel={(item) => item.label}
                isItemEqualToValue={(item, current) => item.value === current.value}
                filter={matchesCountry}
                autoHighlight
            >
                <div ref={anchor}>
                    <ComboboxInput
                        id="country_code"
                        placeholder={t('propertyForm.location.countryPlaceholder')}
                        className="h-10 w-full"
                        inputClassName="font-medium"
                        aria-invalid={Boolean(error)}
                        autoComplete="off"
                        onClick={(event) => event.currentTarget.select()}
                    >
                        <InputGroupAddon>
                            {selected ? (
                                <span aria-hidden="true" className="text-lg leading-none">
                                    {selected.flag}
                                </span>
                            ) : (
                                <GlobeIcon />
                            )}
                        </InputGroupAddon>
                    </ComboboxInput>
                </div>
                <ComboboxContent anchor={anchor}>
                    <ComboboxEmpty>{t('propertyForm.location.countryEmpty')}</ComboboxEmpty>
                    <ComboboxList>
                        {(item) => (
                            <ComboboxItem key={item.value} value={item}>
                                <span aria-hidden="true" className="text-base leading-none">
                                    {item.flag}
                                </span>
                                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                            </ComboboxItem>
                        )}
                    </ComboboxList>
                </ComboboxContent>
            </Combobox>
            {description && !error && <FieldDescription>{description}</FieldDescription>}
            <FieldError>{error}</FieldError>
        </Field>
    );
}

/**
 * The city, typed in or picked with one tap from the cities offered for the
 * country.
 */
function CityField({ value, onChange, suggestions, error }) {
    const { t } = useTranslation();
    const chosen = placeKey(value);

    return (
        <Field data-invalid={error ? true : undefined}>
            <FieldLabel htmlFor="city">{t('propertyForm.fields.city')}</FieldLabel>
            <InputGroup className="h-10">
                <InputGroupAddon>
                    <Building2Icon />
                </InputGroupAddon>
                <InputGroupInput
                    id="city"
                    value={value ?? ''}
                    onChange={(event) => onChange(event.target.value)}
                    placeholder={t('propertyForm.location.cityPlaceholder')}
                    autoComplete="address-level2"
                    className="font-medium"
                    aria-invalid={Boolean(error)}
                />
            </InputGroup>
            {suggestions.length > 0 && (
                <div role="group" aria-label={t('propertyForm.location.cityPicks')} className="flex flex-wrap gap-1.5">
                    {suggestions.map((city) => {
                        const isChosen = placeKey(city) === chosen;

                        return (
                            <button
                                key={city}
                                type="button"
                                aria-pressed={isChosen}
                                onClick={() => onChange(city)}
                                className={cn(
                                    'inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[0.8125rem] font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                                    isChosen
                                        ? 'border-brand-cyan/45 bg-brand-cyan/10 text-brand-ink'
                                        : 'border-border bg-surface text-muted-foreground hover:border-brand-cyan/35 hover:text-foreground',
                                )}
                            >
                                {isChosen && <CheckIcon aria-hidden="true" className="-ms-0.5 size-3.5" />}
                                <span dir="auto">{city}</span>
                            </button>
                        );
                    })}
                </div>
            )}
            <FieldError>{error}</FieldError>
        </Field>
    );
}

/**
 * Where the property is, in three fields: the country, the city and the
 * full address. A city known to be in another country switches the country
 * to it (and back, if the typing moves on to a city that is not known), and
 * picking another country empties a city that belongs elsewhere.
 */
export default function LocationFields({ data, setData, errors, countries, places }) {
    const { t } = useTranslation();
    // The country chosen before one was taken from the city, or null.
    const [countryBeforeGuess, setCountryBeforeGuess] = useState(null);
    const suggestions = useMemo(() => citySuggestions(data.country_code, places), [data.country_code, places]);

    const changeCountry = (code) => {
        setCountryBeforeGuess(null);
        setData((values) => {
            const cityCountry = countryOfCity(values.city, places);

            return { ...values, country_code: code, city: cityCountry && cityCountry !== code ? '' : values.city };
        });
    };

    const changeCity = (city) => {
        const guess = countryOfCity(city, places);

        if (guess && guess !== data.country_code && countries.includes(guess)) {
            setCountryBeforeGuess(guess === countryBeforeGuess ? null : (countryBeforeGuess ?? data.country_code));
            setData((values) => ({ ...values, city, country_code: guess }));
        } else if (!guess && countryBeforeGuess) {
            setCountryBeforeGuess(null);
            setData((values) => ({ ...values, city, country_code: countryBeforeGuess }));
        } else {
            setData('city', city);
        }
    };

    return (
        <div className="flex flex-col gap-5">
            <div className="grid items-start gap-4 sm:grid-cols-2">
                <CountryField
                    value={data.country_code}
                    onChange={changeCountry}
                    countries={countries}
                    error={errors.country_code}
                    description={countryBeforeGuess ? t('propertyForm.location.countryGuessed') : undefined}
                />
                <CityField value={data.city} onChange={changeCity} suggestions={suggestions} error={errors.city} />
            </div>
            <TextareaField
                id="address"
                label={t('propertyForm.fields.address')}
                value={data.address}
                onChange={(value) => setData('address', value)}
                error={errors.address}
                description={t('propertyForm.location.addressHint')}
                placeholder={t('propertyForm.location.addressPlaceholder')}
                autoComplete="street-address"
                dir="auto"
                rows={2}
            />
        </div>
    );
}
