import BrandPanel, { CampPicture, PanelLogo } from '@/Components/BrandPanel';
import { getInitials } from '@/lib/format';
import { countryName, STEPS, timezoneLabel } from '@/lib/onboarding';
import { cn } from '@/lib/utils';
import { CheckIcon, Clock3Icon, CoinsIcon, GlobeIcon, MapPinIcon, UsersRoundIcon } from 'lucide-react';

/**
 * What each step still needs, ticked off from the answers as they are given.
 */
function stepChecklists({ data, planName, isEmailVerified, requiresEmailCode, step }) {
    const staff = data.team.length;
    const isAdminReady = Boolean(data.admin_name.trim() && data.admin_email.trim() && data.admin_password && data.admin_password === data.admin_password_confirmation);

    return {
        plan: [{ label: `${planName} plan, paid ${data.billing_cycle}`, isDone: true }],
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
 * What the current step still needs, side by side on a white card. Shorter
 * screens leave it out, so the picture keeps its room.
 */
function Checklist({ items }) {
    return (
        <ul className="flex flex-wrap gap-x-5 gap-y-2 rounded-2xl bg-white px-4 py-3 text-foreground shadow-(--sidebar-active-shadow) [@media(max-height:44rem)]:hidden">
            {items.map(({ label, isDone }) => (
                <li key={label} className={cn('flex items-center gap-2 text-[0.8125rem] transition-colors duration-300', isDone ? 'font-semibold text-heading' : 'font-medium text-slate-600')}>
                    <span className={cn('flex size-4 shrink-0 items-center justify-center rounded-full transition-all duration-300', isDone ? 'bg-emerald-600 text-white' : 'ring-[1.5px] ring-slate-300 ring-inset')}>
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
 * The steps in one row, joined by a line that fills as they are done: the
 * current one on a white tile, done ones ticked and open to go back to,
 * later ones waiting. One row keeps the panel free for the picture.
 */
function Stepper({ step, furthest, isComplete, onStepClick }) {
    return (
        <ol className="grid grid-cols-4">
            {STEPS.map(({ key, label, icon: Icon }, index) => {
                const isDone = isComplete || index < step;
                const isCurrent = !isComplete && index === step;
                const canOpen = !isComplete && index <= furthest && index !== step;

                return (
                    <li key={key} className="relative flex justify-center">
                        {index < STEPS.length - 1 && (
                            <span aria-hidden="true" className="absolute start-[calc(50%+1.875rem)] top-[1.375rem] h-0.5 w-[calc(100%-3.75rem)] overflow-hidden rounded-full bg-white/20">
                                <span className={cn('block h-full rounded-full bg-emerald-400 transition-[width] duration-700 ease-out', isDone ? 'w-full' : 'w-0')} />
                            </span>
                        )}
                        <button
                            type="button"
                            onClick={() => onStepClick(index)}
                            disabled={!canOpen}
                            aria-current={isCurrent ? 'step' : undefined}
                            className="group/step flex flex-col items-center gap-2 rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-sidebar-ring disabled:cursor-default"
                        >
                            <span
                                className={cn(
                                    'flex size-11 items-center justify-center rounded-2xl transition-[background-color,color,scale] duration-300',
                                    isDone && 'bg-emerald-500 text-white shadow-md shadow-black/15',
                                    isCurrent && 'bg-white text-brand-blue shadow-(--sidebar-active-shadow) ring-4 ring-white/20',
                                    !isDone && !isCurrent && 'bg-white/10 text-white/85 ring-1 ring-white/15 ring-inset',
                                    canOpen && 'group-hover/step:scale-105',
                                )}
                            >
                                {isDone ? <CheckIcon className="size-5 stroke-3" aria-hidden="true" /> : <Icon className="size-5" aria-hidden="true" />}
                            </span>
                            <span className={cn('font-display text-sm leading-tight', isCurrent ? 'font-extrabold text-white' : 'font-semibold text-white/80')}>
                                {label}
                                {isDone && <span className="sr-only"> (done)</span>}
                            </span>
                        </button>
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
        <figure aria-label="Workspace preview" className="flex flex-col gap-3 rounded-2xl bg-white px-4 py-3 text-foreground shadow-[0_24px_50px_-16px_rgb(3_12_60/0.6)] ring-1 ring-white/70 [@media(max-height:42rem)]:hidden">
            <div className="flex items-center gap-3">
                <span
                    className={cn(
                        'flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl text-base font-bold text-white shadow-md ring-1',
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
                    <span className={cn('truncate font-display text-lg leading-tight font-extrabold tracking-[-0.02em] text-heading', !name && 'text-heading/80')}>{name || 'Your company'}</span>
                    <span className="truncate text-sm font-medium text-slate-600">{email || 'Property & accommodation'}</span>
                </div>
                <div className="ms-auto flex shrink-0 flex-col items-end gap-1" aria-label={`${people.length} ${people.length === 1 ? 'user' : 'users'}`}>
                    <div className="flex -space-x-1.5 rtl:space-x-reverse">
                        {people.slice(0, 5).map((person, index) => (
                            <span
                                key={index}
                                className={cn(
                                    'flex size-8 items-center justify-center rounded-full bg-linear-to-br text-[0.6875rem] font-bold text-white ring-2 ring-white',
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
                    <span className="text-xs font-semibold text-slate-600">
                        {people.length} {people.length === 1 ? 'user' : 'users'}
                    </span>
                </div>
            </div>

            {chips.length > 0 && (
                <div className="flex flex-wrap gap-1.5 [@media(max-height:62rem)]:hidden">
                    {chips.map(({ icon: Icon, label }) => (
                        <span key={label} className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-[0.8125rem] font-semibold text-brand-royal ring-1 ring-brand-blue/12 ring-inset">
                            <Icon className="size-3.5 text-brand-royal" aria-hidden="true" /> {label}
                        </span>
                    ))}
                </div>
            )}
        </figure>
    );
}

/**
 * The panel beside the form on wide screens, in the sidebar's royal blue:
 * what is being set up and its steps, the camp in miniature in full view,
 * and a live preview of the workspace under it.
 */
export default function OnboardingAside({ step, furthest, completed, onStepClick, data, planName, isEmailVerified, requiresEmailCode, logoPreview }) {
    const isComplete = Boolean(completed);
    const checklist = isComplete ? [] : stepChecklists({ data, planName, isEmailVerified, requiresEmailCode, step })[STEPS[step].key];

    return (
        <BrandPanel as="aside" aria-label="Your sign-up" className="hidden flex-col px-7 pt-8 pb-7 lg:sticky lg:top-0 lg:flex lg:h-svh xl:px-10 [@media(max-height:46rem)]:pt-5">
            <PanelLogo />

            <h2 className="mt-7 font-display text-[1.9rem] leading-[1.1] font-extrabold tracking-[-0.035em] text-balance xl:text-[2.15rem] [@media(max-height:52rem)]:mt-5 [@media(max-height:52rem)]:text-[1.7rem] [@media(max-height:40rem)]:hidden">
                Your company,{' '}
                <span className="font-serif text-[1.08em] font-normal tracking-normal whitespace-nowrap text-brand-sun italic">{isComplete ? 'up and running.' : 'live in minutes.'}</span>
            </h2>

            <div className="mt-7 flex flex-col gap-4 [@media(max-height:52rem)]:mt-5">
                <Stepper step={step} furthest={furthest} isComplete={isComplete} onStepClick={onStepClick} />
                {checklist.length > 0 && <Checklist items={checklist} />}
            </div>

            {/* As wide as the panel, and clear of the cards above and below it. */}
            <div className="relative -z-10 -mx-7 my-4 min-h-0 flex-1 xl:-mx-10">
                <CampPicture className="absolute inset-0 size-full px-3 motion-safe:animate-fade" />
            </div>

            <WorkspacePreview data={data} completed={completed} logoPreview={logoPreview ?? completed?.logoUrl} />
        </BrandPanel>
    );
}
