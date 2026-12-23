import AuthBackdrop from '@/Components/AuthBackdrop';
import BrandPanel, { PanelLogo } from '@/Components/BrandPanel';
import DrawnUnderline from '@/Components/DrawnUnderline';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { browserTimeZone, fieldId, focusFirstError, readLogo, stepIndex, stepWithError, STEPS } from '@/lib/onboarding';
import { cn } from '@/lib/utils';
import { Head, Link, useForm } from '@inertiajs/react';
import { ArrowLeftIcon, ArrowRightIcon, CircleAlertIcon, RocketIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import CompanyStep from './Partials/CompanyStep';
import IntroVideo, { IntroVideoButton } from './Partials/IntroVideo';
import OnboardingAside from './Partials/OnboardingAside';
import OnboardingComplete from './Partials/OnboardingComplete';
import PlanStep, { planPrice } from './Partials/PlanStep';
import ReviewStep from './Partials/ReviewStep';
import TeamStep from './Partials/TeamStep';

const INITIAL_DATA = {
    name: '',
    logo: null,
    legal_name: '',
    trade_license_number: '',
    expiry_date: '',
    tax_registration_number: '',
    email: '',
    phone: '',
    website: '',
    country_code: '',
    city: '',
    address_line_1: '',
    // Never asked for: set by the country.
    default_currency: '',
    timezone: '',
    admin_name: '',
    admin_email: '',
    admin_password: '',
    admin_password_confirmation: '',
    team: [],
    terms: false,
    fax: '',
};

const LOGO_REQUIRED = 'Upload your company logo.';

// Used where a country's own currency or time zone is not known.
const FALLBACK_REGION = { default_currency: 'AED', timezone: 'Asia/Dubai' };

/**
 * What a company in `country` works in: its currency, and the visitor's own
 * time zone when it is in that country, else the country's main one.
 */
function regionOf(country) {
    if (!country) {
        return { default_currency: '', timezone: '' };
    }

    const ownZone = browserTimeZone();

    return {
        default_currency: country.currency ?? FALLBACK_REGION.default_currency,
        timezone: country.timezones.includes(ownZone) ? ownZone : (country.timezones[0] ?? FALLBACK_REGION.timezone),
    };
}

/**
 * The country the visitor seems to be in, from their time zone, to start the form with.
 */
function guessRegion(countries) {
    const country = countries.find(({ timezones }) => timezones.includes(browserTimeZone()));

    return { country_code: country?.code ?? '', ...regionOf(country) };
}

const readPath = (data, name) => name.split('.').reduce((value, key) => value?.[key], data);

/**
 * The steps' place in the sign-up, for narrow screens where the side panel is hidden.
 */
function MobileProgress({ step }) {
    return (
        <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between text-sm font-semibold">
                <span>
                    Step {step + 1} of {STEPS.length}
                </span>
                <span className="text-white/80">{STEPS[step].label}</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                {STEPS.map(({ key }, index) => (
                    <span key={key} className="h-1.5 overflow-hidden rounded-full bg-white/20">
                        <span className={cn('block h-full rounded-full bg-linear-to-r from-brand-cyan to-white transition-[width] duration-500', index <= step ? 'w-full' : 'w-0')} />
                    </span>
                ))}
            </div>
        </div>
    );
}

/**
 * Signing a company up, from the marketing site: its plan, its details, its team,
 * then a review before it goes live. Each step is checked against the
 * server's rules before the next one opens.
 */
export default function Start({ completed, roles, countries, maxTeam, plans, offer, freeMonths, chosen, termsVersion, requiresEmailCode, introVideo }) {
    // The terms version shown here goes back with the sign-up, so the server records what was actually read.
    const form = useForm('post', route('onboarding.store'), () => ({
        ...INITIAL_DATA,
        ...guessRegion(countries),
        // As chosen on the website's pricing page, if they came from there.
        ...chosen,
        terms_version: termsVersion,
    }));
    const { data } = form;
    const plan = plans.find(({ key }) => key === data.plan);
    // The super admin is one of the plan's users.
    const teamPlaces = plan.users === null ? maxTeam : Math.min(maxTeam, plan.users - 1);

    const [step, setStep] = useState(0);
    const [furthest, setFurthest] = useState(0);
    const [direction, setDirection] = useState('forward');
    const [isChecking, setIsChecking] = useState(false);
    const [hasConnectionError, setHasConnectionError] = useState(false);
    const [logoInfo, setLogoInfo] = useState(null);
    const [isIntroOpen, setIsIntroOpen] = useState(false);
    // When each email was last sent a code, and the emails proved with one; kept here so they outlive the step.
    const [emailCode, setEmailCode] = useState({ sentAt: {}, verified: [] });

    const logoPreview = useMemo(() => (data.logo ? URL.createObjectURL(data.logo) : null), [data.logo]);

    useEffect(() => () => logoPreview && URL.revokeObjectURL(logoPreview), [logoPreview]);

    const nextMemberKey = useRef(1);
    const headingRef = useRef(null);
    const hasMounted = useRef(false);

    useEffect(() => {
        form.setValidationTimeout(400);
        // Row keys only order the list on screen; the server never sees them.
        form.transform((values) => ({ ...values, team: values.team.map(({ key, ...member }) => member) }));
    }, []);

    useEffect(() => {
        if (!hasMounted.current) {
            hasMounted.current = true;

            return;
        }

        window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        headingRef.current?.focus({ preventScroll: true });
    }, [step]);

    const bind = (name) => ({
        id: fieldId(name),
        value: readPath(data, name),
        onChange: (value) => {
            form.setData(name, value);

            // A field showing an error is re-checked as it changes, so the message clears as soon as it is fixed.
            if (form.errors[name]) {
                form.validate(name);
            }

            // So is the confirmation once the password it has to match changes.
            if (name === 'admin_password' && data.admin_password_confirmation !== '') {
                form.validate('admin_password_confirmation');
            }
        },
        onBlur: () => {
            if (readPath(data, name) !== '' || form.invalid(name)) {
                form.validate(name);
            }
        },
        error: form.errors[name],
        valid: form.valid(name) && readPath(data, name) !== '',
    });

    const changeCountry = (code) => {
        form.setData((values) => ({ ...values, country_code: code, ...regionOf(countries.find((country) => country.code === code)) }));
        form.clearErrors('country_code', 'default_currency', 'timezone');
    };

    const chooseLogo = async (file) => {
        if (!file) {
            return;
        }

        const { error, width, height } = await readLogo(file);

        // A wrong file keeps the logo already chosen, if there is one.
        if (error) {
            form.setError('logo', error);

            return;
        }

        form.setData('logo', file);
        form.clearErrors('logo');
        setLogoInfo({ name: file.name, size: file.size, width, height });
    };

    const removeLogo = () => {
        form.setData('logo', null);
        setLogoInfo(null);
    };

    const clearTeamErrors = () => {
        const teamErrors = Object.keys(form.errors).filter((name) => name.startsWith('team'));

        if (teamErrors.length > 0) {
            form.clearErrors(...teamErrors);
        }
    };

    const addMember = () => {
        const index = data.team.length;

        if (index >= teamPlaces) {
            return;
        }

        form.setData('team', [...data.team, { key: nextMemberKey.current++, name: '', email: '', role: 'office_admin', password: '' }]);
        form.clearErrors('team');
        requestAnimationFrame(() => document.getElementById(fieldId(`team.${index}.name`))?.focus());
    };

    const removeMember = (index) => {
        form.setData('team', data.team.filter((_, position) => position !== index));
        clearTeamErrors();
    };

    const goTo = (index) => {
        setDirection(index > step ? 'forward' : 'back');
        setStep(index);
        setFurthest((current) => Math.max(current, index));
        setHasConnectionError(false);
    };

    const launch = () => {
        form.post(route('onboarding.store'), {
            preserveScroll: true,
            onError: (errors) => {
                const target = stepWithError(errors);

                if (target !== step) {
                    goTo(target);
                }

                requestAnimationFrame(() => focusFirstError(errors));
            },
        });
    };

    const submit = (event) => {
        event.preventDefault();

        if (isChecking || form.processing) {
            return;
        }

        const isLastStep = step === STEPS.length - 1;
        // The logo is checked here rather than through Precognition, which would upload it with every check.
        const isLogoMissing = (step === stepIndex('company') || isLastStep) && !data.logo;
        let isAnswered = false;

        setIsChecking(true);
        setHasConnectionError(false);

        if (isLogoMissing) {
            form.setError('logo', LOGO_REQUIRED);
        }

        // The last step checks every field, so launching only sends a sign-up that will succeed.
        form.validate({
            only: isLastStep ? STEPS.flatMap((item) => item.fields) : STEPS[step].fields,
            onSuccess: () => {
                isAnswered = true;

                if (isLogoMissing) {
                    if (step !== stepIndex('company')) {
                        goTo(stepIndex('company'));
                    }

                    requestAnimationFrame(() => focusFirstError({ logo: LOGO_REQUIRED }));

                    return;
                }

                isLastStep ? launch() : goTo(step + 1);
            },
            onValidationError: (response) => {
                const errors = isLogoMissing ? { logo: LOGO_REQUIRED, ...response.data.errors } : (response.data.errors ?? {});
                const target = stepWithError(errors);

                isAnswered = true;

                if (target !== step) {
                    goTo(target);
                }

                requestAnimationFrame(() => focusFirstError(errors));
            },
            onFinish: () => {
                setIsChecking(false);
                setHasConnectionError(!isAnswered);
            },
        });
    };

    const current = STEPS[step];
    const { icon: StepIcon } = current;
    const isLastStep = step === STEPS.length - 1;
    const isBusy = isChecking || form.processing;

    return (
        <div className="auth-theme grid min-h-svh grid-rows-1 bg-canvas font-display text-foreground lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] 2xl:grid-cols-[minmax(0,3fr)_minmax(0,5fr)]">
            <Head title={completed ? 'Workspace ready' : 'Set up your company'} />
            {introVideo && <IntroVideo video={introVideo} open={isIntroOpen} onOpenChange={setIsIntroOpen} />}

            <OnboardingAside
                step={step}
                furthest={furthest}
                completed={completed}
                onStepClick={goTo}
                data={data}
                planName={plan.name}
                isEmailVerified={emailCode.verified.includes(data.email.trim().toLowerCase())}
                requiresEmailCode={requiresEmailCode}
                logoPreview={logoPreview}
            />

            <main className="relative isolate flex min-w-0 flex-col overflow-x-clip px-4 pb-6 sm:px-10 lg:px-12 lg:pt-7 xl:px-16">
                <AuthBackdrop />

                <BrandPanel as="div" className="-mx-4 flex flex-col gap-5 px-5 pt-5 pb-6 sm:-mx-10 sm:px-10 lg:hidden">
                    <div className="flex items-center justify-between gap-4">
                        <PanelLogo tagline={false} />
                        {!completed && (
                            <Link href={route('login')} className="rounded-full px-3.5 py-2 text-sm font-semibold ring-1 ring-white/35 outline-none hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-sidebar-ring">
                                Sign in
                            </Link>
                        )}
                    </div>
                    {!completed && introVideo && <IntroVideoButton video={introVideo} onOpen={() => setIsIntroOpen(true)} onDark className="self-start" />}
                    {!completed && <MobileProgress step={step} />}
                </BrandPanel>

                <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-7 max-lg:pt-7">
                    {!completed && (
                        <div className="hidden items-center justify-end gap-3 text-sm text-slate-600 lg:flex">
                            {introVideo && <IntroVideoButton video={introVideo} onOpen={() => setIsIntroOpen(true)} className="me-auto" />}
                            Already on EstateCamp?
                            <Button variant="outline" className="text-brand-royal" nativeButton={false} render={<Link href={route('login')} />}>
                                Sign in
                            </Button>
                        </div>
                    )}

                    {completed ? (
                        <OnboardingComplete completed={completed} />
                    ) : (
                        <form onSubmit={submit} noValidate aria-busy={isBusy} className="flex flex-1 flex-col gap-7 [&_:is(input,button)]:scroll-mb-28">
                            <header className="flex items-start gap-4">
                                <span aria-hidden="true" className="hidden size-14 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br from-brand-cyan to-brand-royal text-white shadow-lg shadow-brand-royal/30 sm:flex">
                                    <StepIcon className="size-6" />
                                </span>
                                <div className="flex min-w-0 flex-col gap-2">
                                    <h1 ref={headingRef} tabIndex={-1} className="text-[1.9rem] leading-tight font-extrabold tracking-[-0.03em] text-heading outline-none sm:text-[2.25rem]">
                                        {current.title}{' '}
                                        <span key={current.key} className="relative inline-block font-serif text-[1.12em] font-normal tracking-normal text-brand-royal italic">
                                            {current.highlight}
                                            <DrawnUnderline delay={250} className="-bottom-[0.12em] left-[2%] h-[0.28em] w-[96%]" />
                                        </span>
                                    </h1>
                                    <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-slate-600">{current.description}</p>
                                </div>
                            </header>

                            <div
                                key={current.key}
                                className={cn(
                                    'motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500',
                                    direction === 'forward' ? 'motion-safe:slide-in-from-right-6 rtl:motion-safe:slide-in-from-left-6' : 'motion-safe:slide-in-from-left-6 rtl:motion-safe:slide-in-from-right-6',
                                )}
                            >
                                {current.key === 'plan' && <PlanStep form={form} plans={plans} offer={offer} freeMonths={freeMonths} />}
                                {current.key === 'company' && (
                                    <CompanyStep
                                        form={form}
                                        emailCode={emailCode}
                                        setEmailCode={setEmailCode}
                                        requiresEmailCode={requiresEmailCode}
                                        bind={bind}
                                        countries={countries}
                                        countryError={form.errors.country_code ?? form.errors.default_currency ?? form.errors.timezone}
                                        onCountryChange={changeCountry}
                                        logo={{ preview: logoPreview, info: logoInfo, error: form.errors.logo, onChoose: chooseLogo, onRemove: removeLogo }}
                                    />
                                )}
                                {current.key === 'team' && <TeamStep form={form} bind={bind} roles={roles} maxTeam={teamPlaces} plan={plan} onAddMember={addMember} onRemoveMember={removeMember} />}
                                {current.key === 'review' && <ReviewStep form={form} plan={plan} freeMonths={freeMonths} roles={roles} logoPreview={logoPreview} termsVersion={termsVersion} onEdit={goTo} />}
                            </div>

                            {/* Left empty by people; bots that fill every field are turned away. */}
                            <div aria-hidden="true" className="absolute -left-[9999px] size-px overflow-hidden">
                                <label>
                                    Fax
                                    <input type="text" name="fax" tabIndex={-1} autoComplete="off" value={data.fax} onChange={(event) => form.setData('fax', event.target.value)} />
                                </label>
                            </div>

                            {hasConnectionError && (
                                <Alert variant="destructive" role="alert">
                                    <CircleAlertIcon />
                                    <AlertDescription>We could not check your details just now. Please check your connection and try again.</AlertDescription>
                                </Alert>
                            )}

                            <footer className="sticky bottom-3 z-10 mt-auto flex items-center gap-3 rounded-full bg-white/95 p-2 shadow-(--overlay-shadow) ring-1 ring-slate-900/[0.07] backdrop-blur-md sm:bottom-5">
                                {step === 0 && (
                                    <p className="flex min-w-0 flex-col ps-4 leading-tight max-sm:hidden">
                                        <span className="truncate text-sm font-bold text-heading">{plan.name} plan</span>
                                        <span className="truncate text-[0.8125rem] text-slate-600 tabular-nums">{planPrice(plan, data.billing_cycle)}</span>
                                    </p>
                                )}
                                {step > 0 && (
                                    <Button type="button" variant="ghost" size="lg" className="h-12 rounded-full" onClick={() => goTo(step - 1)} disabled={isBusy}>
                                        <ArrowLeftIcon data-icon="inline-start" className="rtl:rotate-180" /> Back
                                    </Button>
                                )}
                                <Button type="submit" variant="brand" size="lg" className="ms-auto h-12 min-w-40 max-sm:flex-1 px-7 text-[0.95rem] shadow-lg shadow-brand-blue/30" disabled={isBusy}>
                                    {isBusy && <Spinner data-icon="inline-start" />}
                                    {isLastStep ? (form.processing ? 'Launching…' : 'Launch workspace') : isChecking ? 'Checking…' : `Continue to ${STEPS[step + 1].label.toLowerCase()}`}
                                    {!isBusy && (isLastStep ? <RocketIcon data-icon="inline-end" /> : <ArrowRightIcon data-icon="inline-end" className="transition-transform group-hover/button:translate-x-0.5 rtl:rotate-180" />)}
                                </Button>
                            </footer>
                        </form>
                    )}
                </div>
            </main>
        </div>
    );
}
