import { Button } from '@/components/ui/button';
import { getInitials } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ArrowRightIcon, Building2Icon, CheckIcon, MailCheckIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { FieldSection } from './OnboardingFields';

// Sparkles around the success badge: position, size and delay.
const SPARKLES = [
    { className: '-top-3 start-2', size: 'size-2.5', delay: '0s' },
    { className: 'top-4 -end-5', size: 'size-2', delay: '0.6s' },
    { className: '-bottom-2 -start-4', size: 'size-1.5', delay: '1.1s' },
    { className: 'bottom-6 -end-8', size: 'size-3', delay: '1.7s' },
    { className: '-top-6 end-10', size: 'size-1.5', delay: '2.3s' },
];

/**
 * Shown once the company is set up: who was emailed what, and the way in.
 */
export default function OnboardingComplete({ completed }) {
    const headingRef = useRef(null);

    useEffect(() => headingRef.current?.focus(), []);

    const recipients = [
        { key: 'company', name: completed.company, email: completed.companyEmail, note: completed.sendsAllAccounts ? 'All accounts' : 'Summary', isCompany: true },
        ...completed.users.map((user) => ({ key: user.email, name: user.name, email: user.email, note: user.role })),
    ];

    return (
        <div className="my-auto flex flex-col gap-8 pb-8 motion-safe:animate-enter">
            <div className="flex flex-col items-start gap-7">
                <div className="relative">
                    <span aria-hidden="true" className="absolute inset-0 rounded-full bg-emerald-500/30 motion-safe:animate-ping-soft" />
                    <span className="relative flex size-20 items-center justify-center rounded-full bg-linear-to-br from-emerald-400 to-emerald-600 text-white shadow-xl shadow-emerald-600/30 ring-8 ring-emerald-500/12">
                        <CheckIcon className="size-9 stroke-3 motion-safe:animate-in motion-safe:zoom-in-50 motion-safe:duration-500" aria-hidden="true" />
                    </span>
                    {SPARKLES.map(({ className, size, delay }) => (
                        <span
                            key={className}
                            aria-hidden="true"
                            className={cn('absolute rotate-45 rounded-[2px] bg-gold motion-safe:animate-twinkle', className, size)}
                            style={{ animationDelay: delay }}
                        />
                    ))}
                </div>

                <div className="flex flex-col gap-3">
                    <h1 ref={headingRef} tabIndex={-1} className="text-[2rem] leading-tight font-extrabold tracking-[-0.03em] text-heading outline-none sm:text-[2.5rem]">
                        {completed.company} is{' '}
                        <span className="relative isolate inline-block font-serif text-[1.12em] font-normal tracking-normal text-brand-royal italic">
                            <span aria-hidden="true" className="absolute inset-x-[-0.12em] bottom-[0.12em] -z-10 h-[0.36em] rounded-full bg-brand-sun" />
                            live.
                        </span>
                    </h1>
                    <p className="max-w-lg text-[0.9375rem] leading-relaxed text-slate-600">
                        Everyone has been emailed their sign-in details. Not there in a few minutes? Check the spam folder.
                    </p>
                </div>
            </div>

            <FieldSection icon={MailCheckIcon} title="Emails sent to" tone="emerald" className="py-2 sm:py-2">
                <ul className="flex flex-col divide-y">
                    {recipients.map(({ key, name, email, note, isCompany }, index) => (
                        <li key={key} className="flex items-center gap-3 py-3.5 motion-safe:animate-enter" style={{ animationDelay: `${120 + index * 70}ms` }}>
                            <span
                                aria-hidden="true"
                                className={cn(
                                    'flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-linear-to-br text-xs font-bold text-white',
                                    isCompany && completed.logoUrl && 'rounded-xl bg-white bg-none ring-1 ring-border',
                                    isCompany && !completed.logoUrl && 'rounded-xl from-brand-navy to-[#0b2a8a]',
                                    !isCompany && (index === 1 ? 'from-gold to-[#d68a00]' : 'from-brand-cyan to-brand-blue'),
                                )}
                            >
                                {isCompany ? (
                                    completed.logoUrl ? <img src={completed.logoUrl} alt="" className="size-full object-contain p-1" /> : <Building2Icon className="size-4" />
                                ) : (
                                    getInitials(name)
                                )}
                            </span>
                            <div className="flex min-w-0 flex-1 flex-col">
                                <span className="truncate text-sm font-bold">{name}</span>
                                <span className="truncate text-[0.8125rem] text-muted-foreground">{email}</span>
                            </div>
                            <span className="hidden shrink-0 items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-brand-royal sm:inline-flex">{note}</span>
                        </li>
                    ))}
                </ul>
            </FieldSection>

            <Button variant="brand" size="lg" className="h-12 px-6 text-[0.95rem] shadow-lg shadow-brand-blue/30 sm:self-start" render={<a href={completed.workspaceUrl} />} nativeButton={false}>
                Go to sign in
                <ArrowRightIcon data-icon="inline-end" className="transition-transform group-hover/button:translate-x-0.5 rtl:rotate-180" />
            </Button>
        </div>
    );
}
