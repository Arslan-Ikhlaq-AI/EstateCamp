import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { getInitials } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Head, useForm } from '@inertiajs/react';
import { CalendarClockIcon, CheckIcon, CircleAlertIcon, CircleXIcon, MailIcon, PhoneIcon, RefreshCwIcon } from 'lucide-react';

const CHOICES = {
    continue: {
        icon: RefreshCwIcon,
        title: 'Continue contract',
        hint: 'I want to stay. Contact me about the new contract.',
        confirm: 'Yes, continue my contract',
        ring: 'has-checked:border-[#15803d] has-checked:bg-[#15803d]/[0.06] has-checked:ring-[#15803d]/25',
        tile: 'bg-[#15803d]/10 text-[#15803d]',
        dot: 'peer-checked:border-[#15803d] peer-checked:bg-[#15803d]',
        button: 'bg-[#15803d] text-white shadow-none hover:bg-[#126c34]',
    },
    terminate: {
        icon: CircleXIcon,
        title: 'Terminate contract',
        hint: 'I want to leave when the contract ends.',
        confirm: 'Yes, terminate my contract',
        ring: 'has-checked:border-[#b42323] has-checked:bg-[#b42323]/[0.05] has-checked:ring-[#b42323]/20',
        tile: 'bg-[#b42323]/10 text-[#b42323]',
        dot: 'peer-checked:border-[#b42323] peer-checked:bg-[#b42323]',
        button: 'bg-[#b42323] text-white shadow-none hover:bg-[#981d1d]',
    },
};

const daysLeftLabel = (days) => (days === 0 ? 'Ends today' : days === 1 ? '1 day left' : `${days} days left`);

/**
 * The company's logo and name, as the client knows it.
 */
function CompanyHeader({ company }) {
    return (
        <header className="flex items-center gap-3.5">
            {company.logo_url ? (
                <img src={company.logo_url} alt="" className="h-12 w-auto max-w-36 rounded-lg object-contain" />
            ) : (
                <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-royal font-bold text-white">
                    {getInitials(company.name)}
                </span>
            )}
            <span dir="auto" className="min-w-0 text-lg leading-tight font-bold">
                {company.name}
            </span>
        </header>
    );
}

/**
 * The contract the client is answering about.
 */
function ContractDetails({ contract }) {
    const rows = [
        ['Contract number', contract.number],
        ['Client', contract.client],
        ['Property', contract.properties.join(', ')],
        ['Rented', contract.units.join('\n')],
        ['Start date', contract.start],
        ['End date', contract.end],
        ['Monthly rent', `${contract.monthlyRent}${contract.beforeVat ? ' + VAT' : ''}`],
    ].filter(([, value]) => value);

    return (
        <dl className="divide-y rounded-2xl border bg-[#f8fafd]">
            {rows.map(([label, value]) => (
                <div key={label} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3 px-4 py-3 sm:grid-cols-[9rem_minmax(0,1fr)] sm:px-5">
                    <dt className="text-sm text-muted-foreground">{label}</dt>
                    <dd dir="auto" className="text-sm font-semibold break-words whitespace-pre-line">
                        {value}
                    </dd>
                </div>
            ))}
        </dl>
    );
}

/**
 * The two choices, and the button that sends the one picked. Coming from a
 * button in the email, that choice is already picked.
 */
function AnswerForm({ token, choice }) {
    const form = useForm({ answer: choice ?? '', note: '' });
    const picked = CHOICES[form.data.answer];

    return (
        <form
            className="flex flex-col gap-5"
            onSubmit={(event) => {
                event.preventDefault();
                form.post(route('contract-notices.store', token));
            }}
        >
            <fieldset className="flex flex-col gap-3">
                <legend className="mb-3 text-lg font-bold">What would you like to do?</legend>
                {Object.entries(CHOICES).map(([answer, { icon: Icon, title, hint, ring, tile, dot }]) => (
                    <label
                        key={answer}
                        className={cn(
                            'flex cursor-pointer items-center gap-4 rounded-2xl border bg-white p-4 transition-colors hover:bg-[#f8fafd] has-checked:ring-3 has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
                            ring,
                        )}
                    >
                        <span aria-hidden="true" className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl', tile)}>
                            <Icon className="size-5" />
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className="font-bold">{title}</span>
                            <span className="text-sm text-muted-foreground">{hint}</span>
                        </span>
                        <input type="radio" name="answer" value={answer} checked={form.data.answer === answer} onChange={() => form.setData('answer', answer)} className="peer sr-only" />
                        <span aria-hidden="true" className={cn('flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-input text-white', dot)}>
                            <CheckIcon className="size-3.5" strokeWidth={3} />
                        </span>
                    </label>
                ))}
            </fieldset>

            <div className="flex flex-col gap-2">
                <label htmlFor="note" className="text-sm font-semibold">
                    Message <span className="font-normal text-muted-foreground">(optional)</span>
                </label>
                <Textarea id="note" dir="auto" rows={2} maxLength={1000} value={form.data.note} onChange={(event) => form.setData('note', event.target.value)} className="bg-white" />
            </div>

            {(form.errors.answer || form.errors.note) && (
                <p role="alert" className="text-sm font-medium text-destructive">
                    {form.errors.answer || form.errors.note}
                </p>
            )}

            <Button type="submit" size="lg" disabled={!picked || form.processing} className={cn('h-13 w-full text-base font-bold', picked?.button)}>
                {form.processing && <Spinner data-icon="inline-start" />}
                {picked ? picked.confirm : 'Choose one above'}
            </Button>
        </form>
    );
}

/**
 * What the client sees once their answer is in, given here or told to the company's staff.
 */
function Answered({ answer, answeredOn, isRecordedByStaff, contract, company }) {
    const isContinuing = answer === 'continue';
    const chose = isRecordedByStaff ? `${company.name} noted that you want to` : 'You chose to';

    return (
        <section role="status" className="flex flex-col items-center gap-4 pt-4 text-center">
            <span
                aria-hidden="true"
                className={cn(
                    'flex size-18 items-center justify-center rounded-full text-white ring-8 motion-safe:animate-mark-pop',
                    isContinuing ? 'bg-[#15803d] ring-[#15803d]/12' : 'bg-brand-royal ring-brand-royal/10',
                )}
            >
                <CheckIcon className="size-9" strokeWidth={2.5} />
            </span>
            <div className="flex flex-col gap-2 pt-2">
                <h1 className="text-[1.75rem] leading-tight font-bold">{isContinuing ? 'Thank you for staying' : 'Your answer is received'}</h1>
                <p className="text-pretty text-muted-foreground">
                    {isContinuing ? (
                        <>
                            {chose} <strong className="text-foreground">continue</strong> contract {contract.number}. {company.name} will contact you about the new contract.
                        </>
                    ) : (
                        <>
                            {chose} <strong className="text-foreground">terminate</strong> contract {contract.number}. It stays in force until {contract.end}. {company.name} will contact you about the next steps.
                        </>
                    )}
                </p>
            </div>
            <p className="text-sm text-muted-foreground">Answered on {answeredOn}</p>
        </section>
    );
}

/**
 * Where a client says whether they continue or terminate a contract that is
 * about to finish, opened from the email's buttons without signing in. It
 * carries the company's own name, in light colours like the email.
 * `state` is "open" (asks), "answered" (shows the answer given) or "closed"
 * (the contract changed or ended, or a newer email was sent).
 */
export default function Answer({ token, choice, state, answer, answeredOn, isRecordedByStaff, contract, company }) {
    return (
        <div className="auth-theme flex min-h-svh flex-col items-center bg-[#eef3fa] px-4 py-6 font-display text-foreground sm:py-12">
            <Head title={`Contract ${contract.number}`}>
                <meta name="robots" content="noindex" />
            </Head>

            <main className="flex w-full max-w-xl flex-col gap-7 rounded-3xl border bg-white p-5 sm:p-9">
                <CompanyHeader company={company} />

                {state === 'open' && (
                    <>
                        <div className="flex flex-col gap-3 rounded-2xl bg-brand-band px-5 py-6 text-white sm:px-6">
                            <p className="text-sm text-white/85">Your contract ends on</p>
                            <h1 className="text-[1.75rem] leading-none font-bold sm:text-3xl">{contract.end}</h1>
                            <span className="mt-1 inline-flex items-center gap-1.5 self-start rounded-full bg-brand-sun px-3 py-1 text-sm font-bold text-[#3d2f05]">
                                <CalendarClockIcon aria-hidden="true" className="size-4" />
                                {daysLeftLabel(contract.daysLeft)}
                            </span>
                        </div>
                        <AnswerForm token={token} choice={choice} />
                        <ContractDetails contract={contract} />
                    </>
                )}

                {state === 'answered' && (
                    <>
                        <Answered answer={answer} answeredOn={answeredOn} isRecordedByStaff={isRecordedByStaff} contract={contract} company={company} />
                        <ContractDetails contract={contract} />
                    </>
                )}

                {state === 'closed' && (
                    <section className="flex flex-col items-center gap-3 py-4 text-center">
                        <span aria-hidden="true" className="flex size-16 items-center justify-center rounded-full bg-muted text-muted-foreground">
                            <CircleAlertIcon className="size-8" />
                        </span>
                        <h1 className="text-2xl font-bold">This link is no longer in use</h1>
                        <p className="text-pretty text-muted-foreground">
                            Contract {contract.number} has changed since this email was sent. Please contact {company.name}.
                        </p>
                    </section>
                )}

                {(company.phone || company.email) && (
                    <footer className="flex flex-col gap-2 border-t pt-5 text-sm">
                        <p className="text-muted-foreground">
                            Questions? Contact <span dir="auto">{company.name}</span>
                        </p>
                        <div className="flex flex-wrap gap-x-5 gap-y-2 font-semibold text-brand-royal">
                            {company.phone && (
                                <a href={`tel:${company.phone.replace(/[^+\d]/g, '')}`} className="inline-flex items-center gap-2 underline-offset-4 hover:underline">
                                    <PhoneIcon aria-hidden="true" className="size-4" />
                                    <span dir="ltr">{company.phone}</span>
                                </a>
                            )}
                            {company.email && (
                                <a href={`mailto:${company.email}`} className="inline-flex min-w-0 items-center gap-2 break-all underline-offset-4 hover:underline">
                                    <MailIcon aria-hidden="true" className="size-4 shrink-0" />
                                    {company.email}
                                </a>
                            )}
                        </div>
                    </footer>
                )}
            </main>
        </div>
    );
}
