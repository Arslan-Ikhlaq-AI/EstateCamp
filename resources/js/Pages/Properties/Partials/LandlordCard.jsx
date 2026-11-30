import { PartyTypeBadge } from '@/Components/LeasingBadges';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { Link } from '@inertiajs/react';
import { Building2Icon, ChevronDownIcon, MailIcon, MapPinIcon, PhoneIcon, StickyNoteIcon, UserIcon, UserRoundIcon } from 'lucide-react';
import { useState } from 'react';
import SectionLink from './SectionLink';
import { Kicker } from './Statement';

/**
 * One way to reach the landlord, as an icon and text; a link when it can be.
 */
function Contact({ icon: Icon, href, isLtr = false, children }) {
    const content = (
        <>
            <Icon aria-hidden="true" className="size-3.5 shrink-0" />
            <span dir={isLtr ? 'ltr' : 'auto'} className="min-w-0 break-words">
                {children}
            </span>
        </>
    );

    return (
        <li className="min-w-0">
            {href ? (
                <a href={href} className="inline-flex max-w-full items-center gap-1.5 text-brand-ink underline-offset-4 hover:underline">
                    {content}
                </a>
            ) : (
                <span className="inline-flex max-w-full items-center gap-1.5">{content}</span>
            )}
        </li>
    );
}

/**
 * A registration or bank detail: what it is over its value.
 */
function Detail({ label, children }) {
    return (
        <div className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-sm font-semibold break-words">{children}</dd>
        </div>
    );
}

/**
 * The landlord's registration and bank details that were filled in, folded
 * away under a View details button. Nothing shows when none were.
 */
function RegistrationAndBank({ landlord }) {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const details = [
        landlord.type === 'company'
            ? { key: 'tradeLicense', label: t('leasing.landlords.form.fields.tradeLicense'), value: landlord.tradeLicenseNumber }
            : { key: 'idNumber', label: t('leasing.landlords.form.fields.idNumber'), value: landlord.idNumber },
        { key: 'trn', label: t('leasing.landlords.form.fields.trn'), value: landlord.taxRegistrationNumber },
        { key: 'bankName', label: t('leasing.landlords.form.fields.bankName'), value: landlord.bankName },
        { key: 'accountName', label: t('leasing.landlords.form.fields.accountName'), value: landlord.accountName && <span dir="auto">{landlord.accountName}</span> },
        {
            key: 'iban',
            label: t('leasing.landlords.form.fields.iban'),
            value: landlord.iban && (
                <span dir="ltr" className="font-mono text-[0.8125rem] break-all">
                    {landlord.iban}
                </span>
            ),
        },
    ].filter((detail) => detail.value);

    if (details.length === 0) {
        return null;
    }

    return (
        <Collapsible
            open={isOpen}
            onOpenChange={setIsOpen}
            render={<section aria-label={t('propertyShow.landlord.registrationAndBank')} />}
            className="flex flex-col border-t border-foreground/[0.08] pt-3"
        >
            <div className="flex items-center justify-between gap-3">
                <Kicker>{t('propertyShow.landlord.registrationAndBank')}</Kicker>
                <CollapsibleTrigger render={<Button type="button" variant="ghost" size="sm" className="group -me-2 shrink-0 text-brand-ink" />}>
                    {isOpen ? t('propertyShow.landlord.hideDetails') : t('propertyShow.landlord.viewDetails')}
                    <ChevronDownIcon data-icon="inline-end" className="transition-transform group-data-[panel-open]:rotate-180" />
                </CollapsibleTrigger>
            </div>
            <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0 [&[hidden]:not([hidden='until-found'])]:hidden">
                <dl className="grid grid-cols-1 gap-x-6 gap-y-3 pt-2 @md:grid-cols-2 @3xl:grid-cols-3 @6xl:grid-cols-5">
                    {details.map(({ key, label, value }) => (
                        <Detail key={key} label={label}>
                            {value}
                        </Detail>
                    ))}
                </dl>
            </CollapsibleContent>
        </Collapsible>
    );
}

/**
 * Who the property is leased from, at the head of its leases: how to
 * reach them, their registration and bank details (folded away), any
 * notes, and the other properties the company leases from them.
 */
export default function LandlordCard({ landlord }) {
    const { t } = useTranslation();
    const can = useCan();
    const isCompany = landlord.type === 'company';
    const contacts = [
        landlord.contactName && { key: 'person', icon: UserRoundIcon, text: landlord.contactName },
        landlord.phone && { key: 'phone', icon: PhoneIcon, text: landlord.phone, href: `tel:${landlord.phone.replace(/\s+/g, '')}`, isLtr: true },
        landlord.email && { key: 'email', icon: MailIcon, text: landlord.email, href: `mailto:${landlord.email}`, isLtr: true },
        landlord.address && { key: 'address', icon: MapPinIcon, text: landlord.address },
    ].filter(Boolean);

    return (
        <div className="@container flex flex-col gap-5 rounded-2xl bg-muted/40 p-4 ring-1 ring-foreground/[0.06] sm:p-5">
            <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-start @2xl:justify-between">
                <div className="flex min-w-0 items-start gap-3.5">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-brand-cyan to-brand-navy text-white shadow-md shadow-brand-navy/15 rtl:bg-linear-to-bl">
                        {isCompany ? <Building2Icon className="size-5" /> : <UserIcon className="size-5" />}
                    </span>
                    <div className="flex min-w-0 flex-col gap-1.5">
                        <Kicker>{t('propertyShow.landlord.title')}</Kicker>
                        <div className="flex flex-wrap items-center gap-2">
                            {can('landlords.view') ? (
                                <Link
                                    href={route('landlords.show', landlord.id)}
                                    dir="auto"
                                    className="font-heading text-[1.0625rem] leading-snug font-bold underline-offset-4 hover:text-brand-ink hover:underline"
                                >
                                    {landlord.name}
                                </Link>
                            ) : (
                                <span dir="auto" className="font-heading text-[1.0625rem] leading-snug font-bold">
                                    {landlord.name}
                                </span>
                            )}
                            <PartyTypeBadge type={landlord.type} />
                        </div>
                        {contacts.length > 0 && (
                            <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[0.8125rem] text-muted-foreground">
                                {contacts.map(({ key, icon, href, isLtr, text }) => (
                                    <Contact key={key} icon={icon} href={href} isLtr={isLtr}>
                                        {text}
                                    </Contact>
                                ))}
                            </ul>
                        )}
                    </div>
                </div>
                {can('landlords.view') && (
                    <div className="shrink-0 ps-12 @2xl:ps-0">
                        <SectionLink href={route('landlords.show', landlord.id)}>{t('propertyShow.landlord.view')}</SectionLink>
                    </div>
                )}
            </div>

            <RegistrationAndBank landlord={landlord} />

            {(landlord.notes || landlord.properties.length > 0) && (
                <div className="flex flex-col gap-3 border-t border-foreground/[0.08] pt-4 text-sm">
                    {landlord.notes && (
                        <p dir="auto" className="flex items-start gap-2 leading-relaxed whitespace-pre-line text-muted-foreground">
                            <StickyNoteIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                            {landlord.notes}
                        </p>
                    )}
                    {landlord.properties.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-muted-foreground">{t('propertyShow.landlord.otherProperties')}</span>
                            {landlord.properties.map((property) => (
                                <Link
                                    key={property.id}
                                    href={route('properties.show', property.id)}
                                    className="inline-flex h-7 items-center gap-1.5 rounded-full bg-card px-3 text-xs font-medium ring-1 ring-foreground/10 transition-colors hover:bg-accent hover:text-brand-ink"
                                >
                                    <span dir="auto">{property.name}</span>
                                    <span className="font-mono text-muted-foreground">{property.code}</span>
                                </Link>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
