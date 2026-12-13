import { ShowcasePicture } from '@/Components/AuthShowcase';
import BrandLogo from '@/Components/BrandLogo';
import { getInitials } from '@/lib/format';
import { countryName, STEPS, timezoneLabel } from '@/lib/onboarding';
import { cn } from '@/lib/utils';
import { CheckIcon, Clock3Icon, CoinsIcon, GlobeIcon, LanguagesIcon, LockKeyholeIcon, MapPinIcon, UsersRoundIcon } from 'lucide-react';

/**
 * What each step still needs, ticked off from the answers as they are given.
 */
function stepChecklists({ data, isEmailVerified, requiresEmailCode, step }) {
    const staff = data.team.length;
    const isAdminReady = Boolean(data.admin_name.trim() && data.admin_email.trim() && data.admin_password && data.admin_password === data.admin_password_confirmation);

    return {
        company: [
            { label: 'Logo and company name', isDone: Boolean(data.logo && data.name.trim()) },
            requiresEmailCode ? { label: 'Verified company email', isDone: isEmailVerified } : { label: 'Company email', isDone: Boolean(data.email.trim()) },
            { label: 'Phone and country', isDone: Boolean(data.phone.trim() && data.country_code) },
        ],
        team: [
            { label: 'Super admin account', isDone: isAdminReady },
            staff > 0
                ? { label: `${staff} staff ${staff === 1 ? 'member' : 'members'}`, isDone: data.team.every((member) => member.name.trim() && member.email.trim()) }
                : { label: 'Staff members (optional)', isDone: false },
        ],
        review: [
            { label: 'Check your details', isDone: step === STEPS.length - 1 },
            { label: 'Accept the terms', isDone: data.terms },
            { label: 'Sign-ins sent by email', isDone: false },
        ],
    };
}

/**
 * What was done, once it is launched and the answers themselves are gone.
 */
function launchedChecklists({ users }) {
    const done = (...labels) => labels.map((label) => ({ label, isDone: true }));

    return {
        company: done('Company profile created', 'Currency and time zone set'),
        team: done(`${users.length} ${users.length === 1 ? 'account' : 'accounts'} created`),
        review: done('Terms accepted', 'Sign-ins sent by email'),
    };
}

/**
 * A step's checklist under its name. Shorter screens only keep the current step's, or none.
 */
function Checklist({ items, isCurrent }) {
    return (
        <ul className={cn('mt-3 flex flex-col gap-2 ps-[3.75rem] [@media(max-height:50rem)]:hidden', !isCurrent && 'hidden')}>
            {items.map(({ label, isDone }) => (
                <li key={label} className={cn('flex items-center gap-2.5 text-base transition-colors duration-300', isDone ? 'font-semibold text-brand-navy' : 'font-semibold text-brand-navy/90')}>
                    <span className={cn('flex size-5 shrink-0 items-center justify-center rounded-full transition-all duration-300', isDone ? 'bg-emerald-500 text-white' : 'bg-white/80 ring-[1.5px] ring-brand-navy/35 ring-inset')}>
                        {isDone && <CheckIcon className="size-2.5 stroke-4 motion-safe:animate-in motion-safe:zoom-in-50" aria-hidden="true" />}
                    </span>
                    {label}
                    {isDone && <span className="sr-only"> (done)</span>}
                </li>
            ))}
        </ul>
    );
}

/**
 * The steps down the side: done ones can be reopened, the current one is
 * solid white, later ones wait in outline. They spread out to fill the panel.
 */
function Stepper({ step, furthest, isComplete, onStepClick, checklists }) {
    return (
        <ol className="flex flex-col [text-shadow:0_0_14px_rgb(255_255_255/0.95),0_0_3px_rgb(255_255_255/0.9)]">
            {STEPS.map(({ key, label, summary, icon: Icon }, index) => {
                const isDone = isComplete || index < step;
                const isCurrent = !isComplete && index === step;
                const canOpen = !isComplete && index <= furthest && index !== step;

                return (
                    <li key={key} className="relative flex gap-4 pb-5 last:pb-0 [@media(max-height:52rem)]:pb-3">
                        {index < STEPS.length - 1 && (
                            <span aria-hidden="true" className="absolute start-[1.375rem] top-[3.25rem] bottom-1 w-0.5 -translate-x-1/2 rounded-full bg-white/90 rtl:translate-x-1/2">
                                <span className={cn('absolute inset-x-0 top-0 rounded-full bg-brand-blue transition-[height] duration-700 ease-out', isDone ? 'h-full' : 'h-0')} />
                            </span>
                        )}
                        <div className="flex min-w-0 flex-col">
                            <button
                                type="button"
                                onClick={() => onStepClick(index)}
                                disabled={!canOpen}
                                aria-current={isCurrent ? 'step' : undefined}
                                className="group/step flex items-center gap-3.5 self-start rounded-xl text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default"
                            >
                                <span
                                    className={cn(
                                        'flex size-11 shrink-0 items-center justify-center rounded-full transition-all duration-500',
                                        isDone && 'bg-brand-blue text-white',
                                        isCurrent && 'bg-brand-royal text-white shadow-md ring-4 shadow-brand-royal/25 ring-brand-blue/15',
                                        !isDone && !isCurrent && 'bg-white/85 text-brand-navy/70 shadow-sm ring-1 ring-white',
                                        canOpen && 'group-hover/step:scale-105',
                                    )}
                                >
                                    {isDone ? <CheckIcon className="size-[1.125rem] stroke-3" aria-hidden="true" /> : <Icon className="size-[1.125rem]" aria-hidden="true" />}
                                </span>
                                <span className="flex flex-col">
                                    <span className={cn('text-[0.8125rem] font-bold tracking-[0.14em] uppercase', isCurrent ? 'text-brand-royal' : 'text-brand-navy/75')}>Step {index + 1}</span>
                                    <span className={cn('font-display text-[1.3125rem] leading-snug font-bold tracking-[-0.02em] transition-colors', isCurrent || isDone ? 'text-brand-navy' : 'text-brand-navy/85', canOpen && 'group-hover/step:text-brand-royal')}>
                                        {label}
                                        {isDone && <span className="sr-only"> (done)</span>}
                                    </span>
                                    <span className={cn('text-base font-semibold text-brand-navy/85 [@media(max-height:52rem)]:hidden', !isCurrent && 'hidden')}>{summary}</span>
                                </span>
                            </button>
                            <Checklist items={checklists[key]} isCurrent={isCurrent} />
                        </div>
                    </li>
                );
            })}
        </ol>
    );
}

/**
 * The workspace as it is being set up, updating with every answer.
 */
function WorkspacePreview({ data, completed, logoPreview }) {
    const name = completed?.company ?? data.name.trim();
    const email = completed?.companyEmail ?? data.email.trim();
    const people = completed ? completed.users.map((user) => user.name) : [data.admin_name, ...data.team.map((member) => member.name)];
    // The answers themselves are gone once it is launched.
    const chips = (completed ? [] : [
        { icon: CoinsIcon, label: data.default_currency },
        { icon: Clock3Icon, label: timezoneLabel(data.timezone).split('/').pop() },
        { icon: MapPinIcon, label: [data.city.trim(), countryName(data.country_code)].filter(Boolean).join(', ') },
    ]).filter((chip) => chip.label);

    return (
        <figure aria-label="Workspace preview" className="flex flex-col gap-2.5 rounded-2xl bg-linear-to-b from-white/25 to-white/10 px-4 py-3 text-brand-navy shadow-[0_18px_44px_-22px_rgb(11_26_92/0.4)] ring-1 ring-white/50 backdrop-blur-sm backdrop-saturate-150 [text-shadow:0_0_10px_rgb(255_255_255/0.7)] [@media(max-height:36rem)]:hidden">
            <figcaption className="flex items-center gap-2 text-xs font-bold tracking-[0.14em] text-brand-navy/80 uppercase">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-500" />
                Your workspace
            </figcaption>
            <div className="flex items-center gap-3">
                <span
                    className={cn(
                        'flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl text-base font-bold text-white shadow-md ring-1 [text-shadow:none]',
                        logoPreview ? 'bg-white shadow-brand-navy/10 ring-slate-200' : 'bg-linear-to-br from-brand-cyan to-brand-blue shadow-brand-blue/25 ring-white/40',
                    )}
                >
                    {logoPreview ? (
                        <img src={logoPreview} alt="" className="size-full object-contain p-1.5 motion-safe:animate-in motion-safe:zoom-in-90" />
                    ) : name ? (
                        getInitials(name)
                    ) : (
                        <GlobeIcon className="size-5" aria-hidden="true" />
                    )}
                </span>
                <div className="flex min-w-0 flex-col">
                    <span className={cn('truncate font-display text-[1.25rem] leading-tight font-bold tracking-[-0.02em]', !name && 'text-brand-navy/80')}>{name || 'Your company'}</span>
                    <span className="truncate text-[0.9375rem] font-semibold text-brand-navy/85">{email || 'Property & accommodation'}</span>
                </div>
                <div className="ms-auto flex shrink-0 flex-col items-end gap-1" aria-label={`${people.length} ${people.length === 1 ? 'user' : 'users'}`}>
                    <div className="flex -space-x-1.5 rtl:space-x-reverse">
                        {people.slice(0, 5).map((person, index) => (
                            <span
                                key={index}
                                className={cn(
                                    'flex size-8 items-center justify-center rounded-full bg-linear-to-br text-[0.6875rem] font-bold text-white ring-2 ring-white [text-shadow:none]',
                                    index === 0 ? 'from-gold to-[#d68a00]' : 'from-brand-ink to-brand-blue',
                                )}
                            >
                                {person.trim() ? getInitials(person) : <UsersRoundIcon className="size-4" aria-hidden="true" />}
                            </span>
                        ))}
                        {people.length > 5 && (
                            <span className="flex size-8 items-center justify-center rounded-full bg-slate-200 text-[0.6875rem] font-bold text-slate-700 ring-2 ring-white">+{people.length - 5}</span>
                        )}
                    </div>
                    <span className="text-xs font-bold text-brand-navy/85">
                        {people.length} {people.length === 1 ? 'user' : 'users'}
                    </span>
                </div>
            </div>

            {chips.length > 0 && (
                <div className="flex flex-wrap gap-1.5 [@media(max-height:46rem)]:hidden">
                    {chips.map(({ icon: Icon, label }) => (
                        <span key={label} className="inline-flex items-center gap-1.5 rounded-full bg-white/35 px-3 py-1 text-sm font-semibold text-brand-navy ring-1 ring-white/70 [text-shadow:none]">
                            <Icon className="size-3.5 text-brand-royal" aria-hidden="true" /> {label}
                        </span>
                    ))}
                </div>
            )}

        </figure>
    );
}

const FACTS = [
    { icon: LanguagesIcon, label: 'English & Arabic' },
    { icon: CoinsIcon, label: 'Your currency & time zone' },
    { icon: LockKeyholeIcon, label: 'Your own sign-in link' },
];

/**
 * The panel beside the form on wide screens: what is being set up and the
 * steps on a light surface, and under them the camp picture carrying a live
 * preview of the workspace.
 */
export default function OnboardingAside({ step, furthest, completed, onStepClick, data, isEmailVerified, requiresEmailCode, logoPreview }) {
    const isComplete = Boolean(completed);
    const checklists = completed ? launchedChecklists(completed) : stepChecklists({ data, isEmailVerified, requiresEmailCode, step });

    return (
        <aside className="relative isolate hidden flex-col gap-5 overflow-hidden bg-[#9fd0f5] p-3 text-brand-navy lg:sticky lg:top-0 lg:flex lg:h-svh">
            <ShowcasePicture className="[&>div]:hidden" isLifted />

            <div className="flex shrink-0 flex-col gap-7 px-5 pt-5 xl:px-8 xl:pt-7 [@media(max-height:52rem)]:gap-5 [@media(max-height:46rem)]:pt-3">
                <BrandLogo />

                <div className="flex flex-col gap-2.5 [@media(max-height:40rem)]:hidden">
                    <h2 className="font-display text-[2rem] leading-[1.08] font-extrabold tracking-[-0.035em] text-balance text-brand-navy [@media(max-height:52rem)]:text-[1.7rem] [@media(min-height:58rem)]:xl:text-[2.35rem]">
                        Your company,{' '}
                        <span className="font-serif font-normal tracking-normal text-brand-royal italic">{isComplete ? 'up and running.' : 'live in minutes.'}</span>
                    </h2>
                    <p className="max-w-lg text-pretty text-[0.9375rem] leading-relaxed font-medium text-brand-navy/80 [@media(max-height:64rem)]:hidden">
                        Properties, rooms, tenants, cheques, maintenance and staff, in one workspace built around how you operate.
                    </p>
                    <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1.5 text-xs font-semibold text-brand-navy/85 [@media(max-height:50rem)]:hidden">
                        {FACTS.map(({ icon: Icon, label }) => (
                            <li key={label} className="flex items-center gap-1.5">
                                <Icon className="size-3.5 text-brand-royal" aria-hidden="true" /> {label}
                            </li>
                        ))}
                    </ul>
                </div>

                <div className="max-w-md">
                    <Stepper step={step} furthest={furthest} isComplete={isComplete} onStepClick={onStepClick} checklists={checklists} />
                </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col justify-end px-5 pb-4 xl:px-8 xl:pb-5">
                <div className="max-w-xl">
                    <WorkspacePreview data={data} completed={completed} logoPreview={logoPreview ?? completed?.logoUrl} />
                </div>
            </div>
        </aside>
    );
}
