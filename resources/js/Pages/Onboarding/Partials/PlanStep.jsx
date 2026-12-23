import { FieldError } from '@/components/ui/field';
import { fieldId } from '@/lib/onboarding';
import { cn } from '@/lib/utils';
import { Building2Icon, CheckIcon, CrownIcon, GiftIcon, HouseIcon, HotelIcon, MessagesSquareIcon, SparklesIcon, UsersRoundIcon } from 'lucide-react';

const number = (value) => value.toLocaleString('en-US');

export const dirhams = (amount) => `AED ${number(amount)}`;

/** The most rooms a plan is for, in words. */
export const planSize = (plan) => (plan.units === null ? 'Any number of rooms' : `Up to ${number(plan.units)} rooms`);

/** What is paid each time, paid yearly or monthly. */
export const planPrice = (plan, billingCycle) => (billingCycle === 'yearly' ? `${dirhams(plan.yearly.now)} a year` : `${dirhams(plan.monthly.now)} a month`);

/** The free months every plan starts with, in words: "first month" or "first 2 months". */
export const freePeriod = (freeMonths) => (freeMonths === 1 ? 'first month' : `first ${freeMonths} months`);

/** The most of what comes with a plan, beside its rooms. */
const planParts = (plan) => [
    { icon: UsersRoundIcon, label: plan.users === null ? 'Unlimited users' : `${number(plan.users)} users` },
    { icon: SparklesIcon, label: `${number(plan.aiQuestions)} AI questions a day` },
    plan.teamChat && { icon: MessagesSquareIcon, label: 'Team chat, quotations and payroll' },
];

/**
 * Yearly or monthly, with what the offer takes off each while it runs.
 */
function BillingChoice({ value, offer, onChange }) {
    const choices = [
        { value: 'yearly', label: 'Pay yearly', note: offer ? `${offer.yearlyOff}% off` : 'Costs less' },
        { value: 'monthly', label: 'Pay monthly', note: offer && `${offer.monthlyOff}% off` },
    ];

    return (
        <fieldset className="inline-flex self-start rounded-full bg-white p-1 shadow-(--elevated-shadow) ring-1 ring-slate-900/[0.07] max-sm:self-stretch">
            <legend className="sr-only">How you pay</legend>
            {choices.map((choice) => (
                <label
                    key={choice.value}
                    className="group/billing flex h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2.5 text-sm max-sm:text-[0.8125rem] font-semibold whitespace-nowrap text-slate-600 transition-colors hover:text-brand-navy has-checked:bg-brand-royal has-checked:text-white has-checked:shadow-md has-checked:shadow-brand-royal/30 has-focus-visible:ring-3 has-focus-visible:ring-ring/50 sm:px-5"
                >
                    <input type="radio" name="billing_cycle" className="sr-only" checked={value === choice.value} onChange={() => onChange(choice.value)} />
                    {choice.label}
                    {choice.note && <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-xs font-bold text-emerald-800 sm:px-2 group-has-checked/billing:bg-white">{choice.note}</span>}
                </label>
            ))}
        </fieldset>
    );
}

/** Each plan in a colour of its own, as the figures on the dashboard. */
const PLAN_LOOKS = [
    { icon: HouseIcon, card: 'from-blue-100 via-blue-50/60', tile: 'bg-brand-royal shadow-brand-royal/35', label: 'text-brand-royal', ring: 'ring-brand-royal shadow-brand-royal/25' },
    { icon: Building2Icon, card: 'from-violet-100 via-violet-50/60', tile: 'bg-violet-600 shadow-violet-600/35', label: 'text-violet-700', ring: 'ring-violet-600 shadow-violet-600/25' },
    { icon: HotelIcon, card: 'from-emerald-100 via-emerald-50/60', tile: 'bg-emerald-600 shadow-emerald-600/35', label: 'text-emerald-700', ring: 'ring-emerald-600 shadow-emerald-600/25' },
    { icon: CrownIcon, card: 'from-amber-100 via-amber-50/60', tile: 'bg-amber-500 shadow-amber-500/35', label: 'text-amber-800', ring: 'ring-amber-500 shadow-amber-500/25' },
];

/**
 * One plan to choose, as a full-width card washed in its colour: its name,
 * how many rooms it is for and what comes with it, then what it costs.
 */
function PlanOption({ plan, look, isChosen, isYearly, freeMonths, onChoose }) {
    const price = isYearly ? plan.yearly.perMonth : plan.monthly.now;
    const { icon: Icon } = look;

    return (
        <label
            className={cn(
                'relative flex cursor-pointer items-start gap-4 overflow-hidden rounded-2xl bg-white bg-linear-to-r to-white p-4 transition-[translate,box-shadow] duration-300 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring/60 sm:items-center sm:p-5 rtl:bg-linear-to-l',
                look.card,
                isChosen ? cn('shadow-xl ring-2', look.ring) : 'shadow-(--elevated-shadow) ring-1 ring-slate-900/[0.07] hover:-translate-y-0.5 hover:shadow-(--elevated-shadow-hover)',
            )}
        >
            <input type="radio" name="plan" id={isChosen ? fieldId('plan') : undefined} className="sr-only" checked={isChosen} onChange={onChoose} />
            <span aria-hidden="true" className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl text-white shadow-md sm:size-12', look.tile)}>
                <Icon className="size-5 sm:size-[1.375rem]" />
            </span>

            <span className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6 lg:max-xl:flex-col lg:max-xl:items-start lg:max-xl:gap-3">
                <span className="flex min-w-0 flex-col gap-2">
                    <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                        <span className={cn('font-display text-lg leading-tight font-extrabold tracking-[-0.02em]', look.label)}>{plan.name}</span>
                        <span className="text-[0.9375rem] font-bold text-heading">{planSize(plan)}</span>
                    </span>
                    <span className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm font-medium text-slate-700">
                        {planParts(plan)
                            .filter(Boolean)
                            .map(({ icon: PartIcon, label }) => (
                                <span key={label} className="flex items-center gap-1.5">
                                    <PartIcon className={cn('size-4 shrink-0', look.label)} aria-hidden="true" /> {label}
                                </span>
                            ))}
                    </span>
                </span>

                <span className="flex shrink-0 flex-col gap-1 tabular-nums sm:items-end lg:max-xl:items-start">
                    {freeMonths > 0 && (
                        <span className="mb-1 inline-flex items-center gap-1 self-start rounded-full bg-linear-to-r sm:self-auto from-amber-50 to-yellow-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 ring-1 ring-amber-300/70">
                            <GiftIcon className="size-3.5" aria-hidden="true" />
                            {freeMonths === 1 ? 'First month free' : `First ${freeMonths} months free`}
                        </span>
                    )}
                    <span className="flex items-baseline gap-1.5">
                        <span className="font-display text-[1.5rem] leading-none font-extrabold tracking-[-0.035em] whitespace-nowrap text-heading">{dirhams(price)}</span>
                        <span className="text-sm font-medium text-slate-600">a month</span>
                    </span>
                    <span className="flex flex-wrap gap-x-2 text-[0.8125rem] font-medium text-slate-600">
                        {price < plan.monthly.full && (
                            <s>
                                <span className="sr-only">Full price </span>
                                {dirhams(plan.monthly.full)}
                            </s>
                        )}
                        {isYearly && <span>{dirhams(plan.yearly.now)} once a year</span>}
                    </span>
                </span>
            </span>

            <span
                aria-hidden="true"
                className={cn('flex size-6 shrink-0 items-center justify-center rounded-full transition-colors', isChosen ? cn('text-white', look.tile) : 'bg-white ring-[1.5px] ring-slate-300 ring-inset')}
            >
                {isChosen && <CheckIcon className="size-3.5 stroke-3 motion-safe:animate-in motion-safe:zoom-in-50" />}
            </span>
        </label>
    );
}

/**
 * The first step: the plan and how it is paid. It opens on the plan chosen
 * on the website, and any other can be chosen here.
 */
export default function PlanStep({ form, plans, offer, freeMonths }) {
    const { data, errors } = form;

    const choose = (field, value) => {
        form.setData(field, value);
        // Another plan may have room for the staff members a smaller one refused.
        form.clearErrors(field, 'team');
    };

    return (
        <div className="flex flex-col gap-5">
            {freeMonths > 0 && (
                <p className="flex items-center gap-3 rounded-2xl bg-linear-to-r from-[#fdeebd] to-amber-50 p-3.5 text-[0.9375rem] font-semibold text-amber-950 ring-1 ring-amber-300/70 rtl:bg-linear-to-l">
                    <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-md shadow-amber-500/30">
                        <GiftIcon className="size-[1.125rem]" />
                    </span>
                    Every plan is free for the {freePeriod(freeMonths)}. You pay only after that.
                </p>
            )}
            <BillingChoice value={data.billing_cycle} offer={offer} onChange={(value) => choose('billing_cycle', value)} />

            <fieldset className="flex flex-col gap-3.5">
                <legend className="sr-only">Plan</legend>
                {plans.map((plan, index) => (
                    <PlanOption key={plan.key} look={PLAN_LOOKS[index % PLAN_LOOKS.length]} plan={plan} isChosen={plan.key === data.plan} isYearly={data.billing_cycle === 'yearly'} freeMonths={freeMonths} onChoose={() => choose('plan', plan.key)} />
                ))}
            </fieldset>
            {(errors.plan || errors.billing_cycle) && <FieldError>{errors.plan ?? errors.billing_cycle}</FieldError>}

            <p className="text-sm text-slate-600">
                Prices do not include VAT.{' '}
                {offer && `The offer ends on ${new Date(`${offer.endsOn}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.`}
            </p>
        </div>
    );
}
