import AuthBackdrop from '@/Components/AuthBackdrop';
import BrandLogo from '@/Components/BrandLogo';
import DrawnUnderline from '@/Components/DrawnUnderline';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { browserTimeZone, fieldId, focusFirstError, readLogo, stepWithError, STEPS } from '@/lib/onboarding';
import { cn } from '@/lib/utils';
import { Head, Link, useForm } from '@inertiajs/react';
import { ArrowLeftIcon, ArrowRightIcon, CircleAlertIcon, RocketIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import CompanyStep from './Partials/CompanyStep';
import OnboardingAside from './Partials/OnboardingAside';
import OnboardingComplete from './Partials/OnboardingComplete';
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
        <div className="flex flex-col gap-2.5 lg:hidden">
            <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-brand-ink">
                    Step {step + 1} of {STEPS.length}
                </span>
                <span className="text-muted-foreground">{STEPS[step].label}</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
                {STEPS.map(({ key }, index) => (
                    <span key={key} className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <span className={cn('block h-full rounded-full bg-brand-gradient transition-[width] duration-500', index <= step ? 'w-full' : 'w-0')} />
                    </span>
                ))}
            </div>
        </div>
    );
}

/**
 * Signing a company up, from the marketing site: its details, its team,
 * then a review before it goes live. Each step is checked against the
 * server's rules before the next one opens.
 */
export default function Start({ completed, roles, countries, maxTeam, termsVersion, requiresEmailCode }) {
    // The terms version shown here goes back with the sign-up, so the server records what was actually read.
    const form = useForm('post', route('onboarding.store'), () => ({
        ...INITIAL_DATA,
        ...guessRegion(countries),
        terms_version: termsVersion,
    }));
    const { data } = form;

    const [step, setStep] = useState(0);
    const [furthest, setFurthest] = useState(0);
    const [direction, setDirection] = useState('forward');
    const [isChecking, setIsChecking] = useState(false);
    const [hasConnectionError, setHasConnectionError] = useState(false);
    const [logoInfo, setLogoInfo] = useState(null);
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

        if (index >= maxTeam) {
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
        const isLogoMissing = (step === 0 || isLastStep) && !data.logo;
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
                    if (step !== 0) {
                        goTo(0);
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
    const isLastStep = step === STEPS.length - 1;
    const isBusy = isChecking || form.processing;

    return (
        <div className="auth-theme grid min-h-svh bg-background font-display text-foreground lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] 2xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <Head title={completed ? 'Workspace ready' : 'Set up your company'} />

            <OnboardingAside
                step={step}
                furthest={furthest}
                completed={completed}
                onStepClick={goTo}
                data={data}
                isEmailVerified={emailCode.verified.includes(data.email.trim().toLowerCase())}
                requiresEmailCode={requiresEmailCode}
                logoPreview={logoPreview}
            />


            <main className="relative isolate flex min-w-0 flex-col overflow-clip px-5 pt-6 pb-10 sm:px-10 lg:px-14 lg:pt-10 xl:px-20">
                <AuthBackdrop />

                <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8">
                    <div className="flex items-center justify-between gap-4">
                        <BrandLogo className="lg:hidden" />
                        {!completed && (
                            <p className="ms-auto text-sm text-muted-foreground">
                                <span className="hidden sm:inline">Already on EstateCamp? </span>
                                <Link href={route('login')} className="rounded-sm font-semibold text-brand-royal underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
                                    Sign in
                                </Link>
                            </p>
                        )}
                    </div>

                    {completed ? (
                        <OnboardingComplete completed={completed} />
                    ) : (
                        <form onSubmit={submit} noValidate aria-busy={isBusy} className="flex flex-1 flex-col gap-8">
                            <MobileProgress step={step} />

                            <header className="flex flex-col gap-3">
                                <p className="hidden items-center gap-3 text-xs font-bold tracking-[0.16em] text-brand-ink uppercase lg:flex">
                                    <span aria-hidden="true" className="h-px w-8 bg-linear-to-r from-gold to-gold/0 rtl:bg-linear-to-l" />
                                    Step {step + 1} of {STEPS.length} · {current.label}
                                </p>
                                <h1 ref={headingRef} tabIndex={-1} className="text-[1.9rem] leading-tight font-extrabold tracking-[-0.03em] text-brand-navy outline-none sm:text-[2.4rem]">
                                    {current.title}{' '}
                                    <span key={current.key} className="relative inline-block font-serif text-[1.12em] font-normal tracking-normal text-brand-royal italic">
                                        {current.highlight}
                                        <DrawnUnderline delay={250} className="-bottom-[0.12em] left-[2%] h-[0.28em] w-[96%]" />
                                    </span>
                                </h1>
                                <p className="max-w-xl text-[0.9375rem] leading-relaxed text-muted-foreground">{current.description}</p>
                            </header>

                            <div
                                key={current.key}
                                className={cn(
                                    'motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500',
                                    direction === 'forward' ? 'motion-safe:slide-in-from-right-6 rtl:motion-safe:slide-in-from-left-6' : 'motion-safe:slide-in-from-left-6 rtl:motion-safe:slide-in-from-right-6',
                                )}
                            >
                                {step === 0 && (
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
                                {step === 1 && <TeamStep form={form} bind={bind} roles={roles} maxTeam={maxTeam} onAddMember={addMember} onRemoveMember={removeMember} />}
                                {step === 2 && <ReviewStep form={form} roles={roles} logoPreview={logoPreview} termsVersion={termsVersion} onEdit={goTo} />}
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

                            <footer className="sticky bottom-0 z-10 -mx-5 mt-auto flex items-center gap-3 border-t bg-white/90 px-5 py-4 backdrop-blur-md sm:-mx-10 sm:px-10 lg:static lg:mx-0 lg:border-t lg:bg-transparent lg:px-0 lg:pt-6 lg:pb-0">
                                {step > 0 && (
                                    <Button type="button" variant="ghost" size="lg" className="h-12 rounded-full" onClick={() => goTo(step - 1)} disabled={isBusy}>
                                        <ArrowLeftIcon data-icon="inline-start" className="rtl:rotate-180" /> Back
                                    </Button>
                                )}
                                <Button type="submit" variant="brand" size="lg" className="ms-auto h-12 min-w-40 rounded-full px-7 text-[0.95rem] shadow-xl ring-4 shadow-brand-blue/25 ring-brand-blue/10 hover:shadow-brand-blue/35" disabled={isBusy}>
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
