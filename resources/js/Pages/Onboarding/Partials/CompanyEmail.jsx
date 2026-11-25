import InputIcon from '@/Components/InputIcon';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Spinner } from '@/components/ui/spinner';
import axios from 'axios';
import { CircleCheckIcon, KeyRoundIcon, MailIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { IconField } from './OnboardingFields';

const CODE_LENGTH = 6;
const RESEND_SECONDS = 60;

const normalise = (email) => email.trim().toLowerCase();

/**
 * Whether `email` was proved with a code during this sign-up.
 */
const isEmailVerified = (emailCode, email) => emailCode.verified.includes(normalise(email));

/**
 * What to tell someone whose code could not be sent or checked.
 */
function failureMessage(error) {
    if (error.response?.status === 429) {
        return 'Too many tries for now. Wait a little, then try again.';
    }

    if (error.response?.status === 419) {
        return 'This page has been open too long. Reload it and try again.';
    }

    const errors = error.response?.data?.errors;

    return errors?.code?.[0] ?? errors?.email?.[0] ?? (error.response?.status === 503 ? error.response.data.message : 'Something went wrong. Check your connection and try again.');
}

/**
 * Seconds left until `time`, counting down on screen.
 */
function useSecondsUntil(time) {
    const [now, setNow] = useState(Date.now);

    useEffect(() => {
        setNow(Date.now());

        const timer = setInterval(() => {
            setNow(Date.now());

            if (Date.now() >= time) {
                clearInterval(timer);
            }
        }, 1000);

        return () => clearInterval(timer);
    }, [time]);

    return Math.max(0, Math.ceil((time - now) / 1000));
}

/**
 * The company's email, proved with a code. Leaving the field sends the
 * code and opens a small box under it, which checks the code once complete.
 */
export default function CompanyEmail({ form, bind, emailCode, setEmailCode, isRequired }) {
    const field = bind('email');
    const email = normalise(form.data.email);
    const [code, setCode] = useState('');
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(null);
    const [sendingTo, setSendingTo] = useState(null);
    const codeRef = useRef(null);
    const latestEmail = useRef(email);
    // Guards against a second send before the first one shows on screen.
    const isSending = useRef(false);
    // Only tried by itself once per email; after that, the button asks again.
    const tried = useRef(new Set());
    const sentAt = emailCode.sentAt[email] ?? 0;
    const wait = useSecondsUntil(sentAt + RESEND_SECONDS * 1000);

    latestEmail.current = email;

    const isVerified = isEmailVerified(emailCode, email);
    const isSendingHere = busy === 'sending' && sendingTo === email;
    const isOpen = !isVerified && email !== '' && (sentAt > 0 || isSendingHere);
    const canSend = !busy && !field.error && /^\S+@\S+\.\S+$/.test(email);
    const verifyError = form.errors.email_verified;

    const clearErrors = () => {
        setError(null);
        form.clearErrors('email_verified');
    };

    const send = async () => {
        if (isSending.current) {
            return;
        }

        isSending.current = true;
        tried.current.add(email);
        clearErrors();
        setBusy('sending');
        setSendingTo(email);

        try {
            await axios.post(route('onboarding.email-code.store'), { email });
            setCode('');
            setEmailCode((current) => ({ ...current, sentAt: { ...current.sentAt, [email]: Date.now() } }));
        } catch (failure) {
            const refused = failure.response?.data?.errors?.email?.[0];

            // An email that cannot be used says so on its own field.
            if (latestEmail.current === email) {
                refused ? form.setError('email', refused) : setError(failureMessage(failure));
            }
        } finally {
            isSending.current = false;
            setBusy(null);
        }
    };

    const verify = async (value) => {
        clearErrors();
        setBusy('verifying');

        try {
            await axios.post(route('onboarding.email-code.verify'), { email, code: value });
            setEmailCode((current) => ({ ...current, verified: [...current.verified, email] }));
        } catch (failure) {
            if (latestEmail.current === email) {
                setError(failureMessage(failure));
                setCode('');
                requestAnimationFrame(() => codeRef.current?.focus());
            }
        } finally {
            setBusy(null);
        }
    };

    const changeCode = (value) => {
        const digits = value.replace(/\D/g, '').slice(0, CODE_LENGTH);

        setCode(digits);
        clearErrors();

        if (digits.length === CODE_LENGTH && !busy) {
            verify(digits);
        }
    };

    const changeEmail = (value) => {
        field.onChange(value);
        setCode('');
        clearErrors();
    };

    const leaveEmail = () => {
        field.onBlur();

        if (canSend && !isVerified && sentAt === 0 && !tried.current.has(email)) {
            send();
        }
    };

    const hint = isVerified ? 'Every account’s details are sent here.' : `We send a code here to verify it${isRequired ? '' : ' (optional for now)'}.`;
    const description = isOpen ? undefined : hint;
    const message = error ?? (field.error ? null : isOpen && verifyError ? `Enter the 6-digit code we sent to ${email}.` : verifyError);

    return (
        <div className="flex flex-col gap-3 sm:col-span-2">
            <IconField
                {...field}
                onChange={changeEmail}
                onBlur={leaveEmail}
                label="Company email"
                icon={MailIcon}
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="info@company.com"
                description={description}
                trailing={
                    <InputGroupAddon align="inline-end" className="pe-1.5">
                        {isVerified ? (
                            <span className="flex items-center gap-1.5 rounded-full bg-success/10 px-2 py-1 text-xs font-bold text-success motion-safe:animate-in motion-safe:zoom-in-95">
                                <CircleCheckIcon className="size-3.5" aria-hidden="true" /> Verified
                            </span>
                        ) : (
                            // Left out rather than disabled, which would grey out the whole field.
                            !isOpen &&
                            canSend && (
                                <InputGroupButton id="email_verified" size="xs" className="font-semibold text-brand-ink" onClick={send}>
                                    Send code
                                </InputGroupButton>
                            )
                        )}
                    </InputGroupAddon>
                }
            />

            {isOpen ? (
                <Field data-invalid={message ? true : undefined} className="rounded-xl border border-brand-cyan/30 bg-brand-cyan/[0.05] p-3 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1">
                    <FieldLabel htmlFor="email_verified" className="text-[0.8125rem] font-semibold">
                        Email code
                    </FieldLabel>
                    <InputGroup className="h-10 bg-white sm:max-w-60">
                        <InputGroupInput
                            ref={codeRef}
                            id="email_verified"
                            value={code}
                            onChange={(event) => changeCode(event.target.value)}
                            readOnly={busy === 'verifying' || isSendingHere}
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            placeholder="000000"
                            aria-invalid={Boolean(message)}
                            aria-describedby="email_verified-hint"
                            className="font-mono text-base font-bold tracking-[0.3em] placeholder:text-muted-foreground/40"
                        />
                        <InputIcon icon={KeyRoundIcon} />
                        {(busy === 'verifying' || isSendingHere) && (
                            <InputGroupAddon align="inline-end" className="pe-3">
                                <Spinner className="size-4" />
                            </InputGroupAddon>
                        )}
                    </InputGroup>
                    <div id="email_verified-hint" aria-live="polite">
                        {message ? <FieldError>{message}</FieldError> : (
                            <FieldDescription className="text-[0.8125rem]">
                                {isSendingHere ? `Sending a code to ${email}…` : `We sent a 6-digit code to ${email}. Not there? Check the spam folder.`}
                            </FieldDescription>
                        )}
                    </div>
                    <Button type="button" variant="link" size="sm" className="h-auto justify-start p-0 text-[0.8125rem]" onClick={send} disabled={Boolean(busy) || wait > 0}>
                        {busy === 'sending' ? 'Sending…' : wait > 0 ? `Send again in ${wait}s` : 'Send a new code'}
                    </Button>
                </Field>
            ) : (
                message && !isVerified && <FieldError>{message}</FieldError>
            )}
        </div>
    );
}
