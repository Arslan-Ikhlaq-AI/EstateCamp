import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { countryName, STEPS } from '@/lib/onboarding';
import { cn } from '@/lib/utils';
import { CrownIcon, PencilIcon, ShieldCheckIcon } from 'lucide-react';
import { useState } from 'react';
import { PersonAvatar, ROLE_ICONS } from './TeamStep';
import TermsDialog from './TermsDialog';

/**
 * One step's answers, with a button back to that step.
 */
function SummaryCard({ step, onEdit, children }) {
    const { icon: Icon, label } = STEPS[step];

    return (
        <section className="not-first:border-t not-first:pt-8">
            <header className="flex items-center gap-3 pb-4">
                <span className="flex size-9 items-center justify-center rounded-xl bg-linear-to-br from-brand-cyan/15 to-brand-navy/10 text-brand-ink ring-1 ring-brand-cyan/20">
                    <Icon className="size-4.5" aria-hidden="true" />
                </span>
                <h2 className="flex-1 text-[0.95rem] font-bold tracking-tight">{label}</h2>
                <Button type="button" variant="ghost" size="sm" onClick={() => onEdit(step)} aria-label={`Edit ${label.toLowerCase()} details`}>
                    <PencilIcon data-icon="inline-start" /> Edit
                </Button>
            </header>
            {children}
        </section>
    );
}

/**
 * Label and value pairs, skipping those left empty.
 */
function Details({ items }) {
    return (
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            {items
                .filter(([, value]) => value)
                .map(([label, value, wide]) => (
                    <div key={label} className={cn('flex min-w-0 flex-col gap-0.5', wide && 'sm:col-span-2')}>
                        <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</dt>
                        <dd className="truncate text-sm font-semibold text-foreground">{value}</dd>
                    </div>
                ))}
        </dl>
    );
}

/**
 * Step 3: everything entered, and the terms.
 */
export default function ReviewStep({ form, roles, logoPreview, termsVersion, onEdit }) {
    const { data } = form;
    const [isReadingTerms, setIsReadingTerms] = useState(false);

    const acceptTerms = (isAccepted) => {
        form.setData('terms', isAccepted);
        form.clearErrors('terms');
    };
    const roleName = (value) => roles.find((role) => role.value === value)?.name;
    const people = [{ name: data.admin_name, email: data.admin_email, role: 'super_admin' }, ...data.team];

    return (
        <div className="flex flex-col gap-8">
            <SummaryCard step={0} onEdit={onEdit}>
                <div className="mb-4 flex items-center gap-4 border-b pb-4">
                    <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[conic-gradient(#eef1f6_25%,#fff_0_50%,#eef1f6_0_75%,#fff_0)] bg-size-[14px_14px] ring-1 ring-border">
                        {logoPreview && <img src={logoPreview} alt={`${data.name} logo`} className="size-full object-contain p-2" />}
                    </span>
                    <span className="min-w-0 truncate text-base font-bold tracking-tight">{data.name}</span>
                </div>
                <Details
                    items={[
                        ['Legal name', data.legal_name],
                        ['Registration', [data.trade_license_number, data.expiry_date && `expires ${new Date(`${data.expiry_date}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`].filter(Boolean).join(', ')],
                        ['Tax number', data.tax_registration_number],
                        ['Email', data.email],
                        ['Phone', data.phone],
                        ['Website', data.website],
                        ['Location', [data.address_line_1, data.city, countryName(data.country_code)].filter(Boolean).join(', '), true],
                    ]}
                />
            </SummaryCard>

            <SummaryCard step={1} onEdit={onEdit}>
                <ul className="flex flex-col divide-y">
                    {people.map((person, index) => {
                        const Icon = ROLE_ICONS[person.role] ?? ShieldCheckIcon;

                        return (
                            <li key={person.key ?? 'owner'} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                                <PersonAvatar name={person.name} isOwner={index === 0} className="size-9 text-xs" />
                                <div className="flex min-w-0 flex-1 flex-col">
                                    <span className="truncate text-sm font-bold">{person.name}</span>
                                    <span className="truncate text-[0.8125rem] text-muted-foreground">{person.email}</span>
                                </div>
                                <span
                                    className={cn(
                                        'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ring-1',
                                        person.role === 'super_admin' ? 'bg-gold/15 text-gold-ink ring-gold/30' : 'bg-brand-cyan/10 text-brand-ink ring-brand-cyan/25',
                                    )}
                                >
                                    {index === 0 ? <CrownIcon className="size-3.5" aria-hidden="true" /> : <Icon className="size-3.5" aria-hidden="true" />}
                                    {roleName(person.role)}
                                </span>
                            </li>
                        );
                    })}
                </ul>
            </SummaryCard>

            <Field
                orientation="horizontal"
                data-invalid={form.errors.terms || form.errors.terms_version ? true : undefined}
                className="items-start border-t pt-6"
            >
                <Checkbox
                    id="terms"
                    checked={data.terms}
                    onCheckedChange={acceptTerms}
                    aria-required="true"
                    aria-invalid={Boolean(form.errors.terms)}
                    aria-describedby={form.errors.terms ? 'terms-error' : undefined}
                    className="mt-0.5 size-5"
                />
                <div className="flex flex-col gap-1">
                    <FieldLabel htmlFor="terms" className="block text-sm leading-relaxed font-medium">
                        I am authorised to register {data.name.trim() || 'this company'}, and on its behalf I have read and accept the{' '}
                        <button
                            id="terms_version"
                            type="button"
                            onClick={() => setIsReadingTerms(true)}
                            className="rounded-sm font-semibold text-brand-ink underline decoration-brand-cyan/40 underline-offset-4 outline-none hover:decoration-brand-cyan focus-visible:ring-3 focus-visible:ring-ring/50"
                        >
                            Terms of Service
                        </button>
                        , including my company’s responsibility for its data, contracts and users.
                    </FieldLabel>
                    {form.errors.terms && <FieldError id="terms-error">{form.errors.terms}</FieldError>}
                    {form.errors.terms_version && <FieldError>{form.errors.terms_version}</FieldError>}
                </div>
            </Field>

            <TermsDialog
                open={isReadingTerms}
                onOpenChange={setIsReadingTerms}
                version={termsVersion}
                onAccept={() => {
                    acceptTerms(true);
                    setIsReadingTerms(false);
                }}
            />
        </div>
    );
}
