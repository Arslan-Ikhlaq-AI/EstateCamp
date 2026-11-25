import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { COUNTRY_KEYWORDS, countryName } from '@/lib/onboarding';
import { cn } from '@/lib/utils';
import {
    Building2Icon,
    CalendarClockIcon,
    ChevronDownIcon,
    FileBadgeIcon,
    FileSignatureIcon,
    FileTextIcon,
    GlobeIcon,
    MapPinIcon,
    MapPinnedIcon,
    PhoneIcon,
    ReceiptTextIcon,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import CompanyEmail from './CompanyEmail';
import LogoUpload from './LogoUpload';
import { IconCombobox, IconField } from './OnboardingFields';

// Not needed to start, so kept folded away.
const EXTRA_FIELDS = ['legal_name', 'trade_license_number', 'expiry_date', 'tax_registration_number', 'website', 'city', 'address_line_1'];

/**
 * The optional details, folded away until asked for, already filled in, or in need of fixing.
 */
function ExtraDetails({ form, bind }) {
    const hasError = EXTRA_FIELDS.some((name) => form.errors[name]);
    const [isOpen, setIsOpen] = useState(() => EXTRA_FIELDS.some((name) => form.data[name] !== ''));

    // Stays open after the error is fixed, so the field does not fold away while it is typed in.
    useEffect(() => {
        if (hasError) {
            setIsOpen(true);
        }
    }, [hasError]);

    const isShown = isOpen || hasError;

    return (
        <Collapsible open={isShown} onOpenChange={setIsOpen} className="border-t pt-6">
            <CollapsibleTrigger className="group/extra flex w-full items-center gap-3 rounded-xl text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-brand-cyan/15 to-brand-navy/10 text-brand-ink ring-1 ring-brand-cyan/20">
                    <FileTextIcon className="size-4.5" aria-hidden="true" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[0.95rem] font-bold tracking-tight">More details <span className="ms-1 text-xs font-medium text-muted-foreground">Optional</span></span>
                    <span className="text-[0.8125rem] text-muted-foreground">Registration, tax, website and address.</span>
                </span>
                <ChevronDownIcon className={cn('size-5 shrink-0 text-muted-foreground transition-transform duration-200', isShown && 'rotate-180')} aria-hidden="true" />
            </CollapsibleTrigger>
            <CollapsibleContent className="grid gap-5 pt-6 motion-safe:animate-enter sm:grid-cols-2">
                <IconField {...bind('legal_name')} label="Legal name" icon={FileSignatureIcon} placeholder="As registered" />
                <IconField {...bind('website')} label="Website" icon={GlobeIcon} inputMode="url" autoComplete="url" placeholder="company.com" />
                <IconField {...bind('trade_license_number')} label="Registration number" icon={FileBadgeIcon} placeholder="Company or licence number" />
                <IconField {...bind('expiry_date')} label="Registration expiry" icon={CalendarClockIcon} type="date" />
                <IconField {...bind('tax_registration_number')} label="Tax number" icon={ReceiptTextIcon} autoCapitalize="characters" maxLength={50} placeholder="VAT, GST or tax ID" />
                <IconField {...bind('city')} label="City" icon={MapPinnedIcon} autoComplete="address-level2" placeholder="City" />
                <IconField {...bind('address_line_1')} label="Office address" icon={MapPinIcon} autoComplete="address-line1" placeholder="Street, building and suite" className="sm:col-span-2" />
            </CollapsibleContent>
        </Collapsible>
    );
}

/**
 * Step 1: what a company needs to start (its logo, name, proved email, phone
 * and country, which sets its currency and time zone), then optional details.
 */
export default function CompanyStep({ form, bind, emailCode, setEmailCode, requiresEmailCode, countries, countryError, onCountryChange, logo }) {
    const countryItems = useMemo(
        () =>
            countries
                .map(({ code }) => ({ value: code, label: countryName(code), hint: code, keywords: COUNTRY_KEYWORDS[code] }))
                .sort((first, second) => first.label.localeCompare(second.label)),
        [countries],
    );

    return (
        <div className="flex flex-col gap-8">
            <div className="grid gap-6 sm:grid-cols-2">
                <div className="sm:col-span-2">
                    <LogoUpload {...logo} />
                </div>
                <IconField {...bind('name')} label="Company name" icon={Building2Icon} placeholder="Northwind Properties" autoComplete="organization" className="sm:col-span-2" />
                <CompanyEmail form={form} bind={bind} emailCode={emailCode} setEmailCode={setEmailCode} isRequired={requiresEmailCode} />
                <IconField {...bind('phone')} label="Company phone" icon={PhoneIcon} type="tel" autoComplete="tel" placeholder="+ country code and number" />
                <IconCombobox
                    {...bind('country_code')}
                    onChange={onCountryChange}
                    error={countryError}
                    label="Country"
                    icon={GlobeIcon}
                    items={countryItems}
                    placeholder="Search for your country"
                    emptyText="No country matches that search."
                    description="Sets your currency and time zone."
                />
            </div>

            <ExtraDetails form={form} bind={bind} />
        </div>
    );
}
