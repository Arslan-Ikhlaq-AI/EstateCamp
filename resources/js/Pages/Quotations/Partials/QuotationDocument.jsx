import { useTranslation } from '@/hooks/use-translation';
import { getInitials } from '@/lib/format';
import { cn } from '@/lib/utils';
import { usePage } from '@inertiajs/react';
import { CircleCheckIcon, CircleXIcon, HourglassIcon, MessageCircleQuestionIcon, SparklesIcon } from 'lucide-react';

/**
 * How long a quotation runs, in years when it is whole years.
 */
export function useTermLabel() {
    const { t } = useTranslation();

    return (months) =>
        months >= 12 && months % 12 === 0 ? t('quotations.document.years', { count: months / 12 }) : t('quotations.document.months', { count: months });
}

/** The letter that opens a quotation of `type`, before anything is written over it. */
export function useDefaultMessage() {
    const { t } = useTranslation();
    const { company } = usePage().props.auth;

    return (type, { contact, property }) =>
        t(`quotations.document.intro.${type}`, {
            name: contact?.split(' ')[0] || t('quotations.document.sirOrMadam'),
            property: property || t('quotations.document.yourBuilding'),
            company: company?.name ?? '',
        });
}

/**
 * A quotation as its reader sees it, on white paper whatever the theme: the
 * company's letterhead, who it is for, the letter, what is offered and for
 * how much, the terms, and the place to accept or decline (or, once they
 * have, their answer). `compact` tightens it for the live preview beside the form.
 */
export default function QuotationDocument({ quotation, currency, compact = false, className }) {
    const { t, formatCurrency, formatDate } = useTranslation();
    const { company } = usePage().props.auth;
    const termLabel = useTermLabel();
    const defaultMessage = useDefaultMessage();
    const isMarketing = quotation.type === 'marketing';
    const isLease = quotation.type === 'landlord';
    const periodLabel = t(`quotations.document.per.${quotation.period}`);
    const total = quotation.lines.reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.rate) || 0), 0);
    const termTotal = quotation.termMonths ? (quotation.period === 'year' ? (total * quotation.termMonths) / 12 : total * quotation.termMonths) : null;
    const message = quotation.message ?? defaultMessage(quotation.type, { contact: quotation.recipient.contact, property: quotation.property });
    const pad = compact ? 'px-6' : 'px-6 sm:px-10';

    const terms = [
        quotation.termMonths && { label: isLease ? t('quotations.document.leaseTerm') : t('quotations.document.term'), value: termLabel(quotation.termMonths) },
        quotation.paymentsPerYear && {
            label: t('quotations.document.payments'),
            value: quotation.paymentsPerYear === 12 ? t('quotations.document.monthly') : t('quotations.document.chequesAYear', { count: quotation.paymentsPerYear }),
        },
        quotation.deposit > 0 && { label: t('quotations.document.deposit'), value: formatCurrency(quotation.deposit, currency) },
        quotation.rentFreeMonths > 0 && { label: t('quotations.document.rentFree'), value: t('quotations.document.months', { count: quotation.rentFreeMonths }) },
    ].filter(Boolean);

    return (
        <article
            aria-label={t('quotations.document.label', { number: quotation.number })}
            className={cn('overflow-hidden rounded-xl bg-white text-[#0b1238] shadow-(--card-shadow) ring-1 ring-[#0b1238]/[0.08] [color-scheme:light]', className)}
        >
            <header className={cn('flex flex-wrap items-start justify-between gap-6 pt-8 pb-6', pad)}>
                <div className="flex min-w-0 items-center gap-3">
                    {company?.logo_url ? (
                        <img src={company.logo_url} alt="" className="size-12 rounded-xl object-contain ring-1 ring-[#e4e8f0]" />
                    ) : (
                        <span className="flex size-12 items-center justify-center rounded-xl bg-linear-to-br from-[#1cb5e0] to-[#000851] text-sm font-bold text-white rtl:bg-linear-to-bl">
                            {getInitials(company?.short_name ?? company?.name ?? 'EC')}
                        </span>
                    )}
                    <div className="min-w-0">
                        <p className="truncate font-heading text-base font-bold">
                            <bdi>{company?.name}</bdi>
                        </p>
                        <p className="text-xs text-[#5b6482]">{t('quotations.document.preparedBy', { name: quotation.preparedBy })}</p>
                    </div>
                </div>
                <div className="text-end">
                    <p className="text-[0.6875rem] font-bold tracking-[0.18em] text-[#0b72a8] uppercase">{t(`quotations.document.kind.${quotation.type}`)}</p>
                    <p className="font-heading text-lg font-bold tabular-nums">{quotation.number}</p>
                </div>
            </header>

            <div className={cn('grid gap-x-8 gap-y-5 border-y border-[#e4e8f0] bg-[#f7f9fc] py-5 text-[0.8125rem] sm:grid-cols-2', pad)}>
                <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-[0.6875rem] font-semibold tracking-wider text-[#5b6482] uppercase">
                        {isMarketing ? t('quotations.document.sentTo') : t('quotations.document.preparedFor')}
                    </p>
                    <p className="text-[0.9375rem] font-semibold">
                        <bdi>{quotation.recipient.name || '—'}</bdi>
                    </p>
                    {isMarketing ? (
                        <p className="text-[#5b6482]">{t('quotations.document.audience', { count: quotation.audience?.sent || quotation.audienceSize || 0 })}</p>
                    ) : (
                        <>
                            {quotation.recipient.contact && quotation.recipient.contact !== quotation.recipient.name && (
                                <p className="text-[#5b6482]">
                                    {t('quotations.document.attention', { name: quotation.recipient.contact })}
                                </p>
                            )}
                            {quotation.recipient.email && (
                                <p dir="ltr" className="truncate text-[#5b6482] rtl:text-end">
                                    {quotation.recipient.email}
                                </p>
                            )}
                        </>
                    )}
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
                    <div>
                        <dt className="text-[#5b6482]">{t('quotations.document.date')}</dt>
                        <dd className="font-medium">{formatDate(quotation.sentOn ?? quotation.createdOn)}</dd>
                    </div>
                    <div>
                        <dt className="text-[#5b6482]">{t('quotations.document.validUntil')}</dt>
                        <dd className="font-medium">{formatDate(quotation.validUntil)}</dd>
                    </div>
                    <div className="col-span-2">
                        <dt className="text-[#5b6482]">{isLease ? t('quotations.document.building') : t('quotations.document.property')}</dt>
                        <dd className="font-medium">
                            <bdi>{quotation.property || '—'}</bdi>
                        </dd>
                    </div>
                </dl>
            </div>

            <section className={cn('pt-7', pad)}>
                <h2 className={cn('font-heading font-bold tracking-tight text-balance', compact ? 'text-xl' : 'text-2xl')}>
                    <bdi>{quotation.title || t('quotations.document.untitled')}</bdi>
                </h2>
                <p className="mt-3 text-[0.875rem] leading-relaxed whitespace-pre-line text-[#3c4566]">
                    <bdi>{message}</bdi>
                </p>
            </section>

            <section className={cn('pt-7', pad)}>
                <div className="overflow-hidden rounded-xl ring-1 ring-[#e4e8f0]">
                    <table className="w-full text-[0.8125rem]">
                        <thead className="bg-[#f4f6fa] text-[0.6875rem] font-semibold tracking-wider text-[#5b6482] uppercase">
                            <tr>
                                <th scope="col" className="px-4 py-2.5 text-start">
                                    {t('quotations.document.columns.item')}
                                </th>
                                {!isMarketing && (
                                    <th scope="col" className="px-3 py-2.5 text-end">
                                        {t('quotations.document.columns.quantity')}
                                    </th>
                                )}
                                <th scope="col" className="px-3 py-2.5 text-end">
                                    {t('quotations.document.columns.rate')}
                                </th>
                                {!isMarketing && (
                                    <th scope="col" className="px-4 py-2.5 text-end">
                                        {t('quotations.document.columns.amount')}
                                    </th>
                                )}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[#eef1f6]">
                            {quotation.lines.map((line, index) => {
                                const amount = (Number(line.quantity) || 0) * (Number(line.rate) || 0);
                                const isIncluded = !(Number(line.rate) > 0);

                                return (
                                    <tr key={index} className="align-top">
                                        <td className="px-4 py-3">
                                            <p className="font-semibold">
                                                <bdi>{line.description || t('quotations.document.untitledLine')}</bdi>
                                            </p>
                                            {line.detail && (
                                                <p className="mt-0.5 text-xs text-[#5b6482]">
                                                    <bdi>{line.detail}</bdi>
                                                </p>
                                            )}
                                        </td>
                                        {!isMarketing && <td className="px-3 py-3 text-end tabular-nums">{line.quantity || '—'}</td>}
                                        <td className="px-3 py-3 text-end whitespace-nowrap tabular-nums">
                                            {isIncluded ? (
                                                <span className="font-medium text-[#15803d]">{t('quotations.document.included')}</span>
                                            ) : isMarketing ? (
                                                <span className="font-semibold">{t('quotations.document.fromRate', { amount: formatCurrency(Number(line.rate), currency), period: periodLabel })}</span>
                                            ) : (
                                                formatCurrency(Number(line.rate), currency)
                                            )}
                                        </td>
                                        {!isMarketing && (
                                            <td className="px-4 py-3 text-end font-semibold whitespace-nowrap tabular-nums">
                                                {isIncluded ? '—' : formatCurrency(amount, currency)}
                                            </td>
                                        )}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                {!isMarketing && (
                    <div className="mt-4 flex justify-end">
                        <dl className="flex w-full max-w-xs flex-col gap-2 text-[0.8125rem]">
                            <div className="flex items-center justify-between gap-4 rounded-xl bg-[#000851] px-4 py-3 text-white">
                                <dt className="font-medium text-white/75">{t(`quotations.document.total.${quotation.period}`)}</dt>
                                <dd className="font-heading text-lg font-bold tabular-nums">{formatCurrency(total, currency)}</dd>
                            </div>
                            {termTotal !== null && termTotal > 0 && (
                                <div className="flex items-center justify-between gap-4 px-4">
                                    <dt className="text-[#5b6482]">{t('quotations.document.overTerm', { term: termLabel(quotation.termMonths) })}</dt>
                                    <dd className="font-semibold tabular-nums">{formatCurrency(termTotal, currency)}</dd>
                                </div>
                            )}
                        </dl>
                    </div>
                )}
            </section>

            {terms.length > 0 && (
                <section className={cn('pt-7', pad)}>
                    <h3 className="text-[0.6875rem] font-semibold tracking-wider text-[#5b6482] uppercase">{t('quotations.document.terms')}</h3>
                    <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                        {terms.map((term) => (
                            <div key={term.label} className="flex items-center justify-between gap-3 rounded-lg border border-[#e4e8f0] px-3.5 py-2.5 text-[0.8125rem]">
                                <dt className="text-[#5b6482]">{term.label}</dt>
                                <dd className="font-semibold">{term.value}</dd>
                            </div>
                        ))}
                    </dl>
                </section>
            )}

            <div className={cn('pt-7 pb-8', pad)}>
                <Answer quotation={quotation} />
            </div>
        </article>
    );
}

/**
 * The foot of the quotation: the reader's buttons while it is open, or what
 * became of it. The buttons only work on the reader's own copy.
 */
function Answer({ quotation }) {
    const { t, formatDate } = useTranslation();
    const { company } = usePage().props.auth;
    const decidedOn = quotation.decidedAt ? formatDate(quotation.decidedAt.slice(0, 10)) : null;

    if (quotation.status === 'accepted' || quotation.status === 'declined') {
        const isAccepted = quotation.status === 'accepted';
        const Icon = isAccepted ? CircleCheckIcon : CircleXIcon;

        return (
            <div className={cn('flex gap-3.5 rounded-xl p-4 ring-1', isAccepted ? 'bg-[#15803d]/[0.06] ring-[#15803d]/20' : 'bg-[#d03b3b]/[0.05] ring-[#d03b3b]/20')}>
                <Icon className={cn('mt-0.5 size-5 shrink-0', isAccepted ? 'text-[#15803d]' : 'text-[#d03b3b]')} />
                <div className="flex flex-col gap-1.5 text-[0.8125rem]">
                    <p className="text-[0.9375rem] font-semibold">
                        {t(isAccepted ? 'quotations.document.acceptedBy' : 'quotations.document.declinedBy', { name: quotation.decision.by, date: decidedOn })}
                    </p>
                    {quotation.decision.note && (
                        <p className="text-[#3c4566] italic">
                            <bdi>“{quotation.decision.note}”</bdi>
                        </p>
                    )}
                </div>
            </div>
        );
    }

    if (quotation.status === 'expired') {
        return (
            <p className="flex items-center gap-2.5 rounded-xl bg-[#b45309]/[0.07] p-4 text-[0.8125rem] font-medium text-[#8a4a08] ring-1 ring-[#b45309]/20">
                <HourglassIcon className="size-4 shrink-0" />
                {t('quotations.document.expiredOn', { date: formatDate(quotation.validUntil) })}
            </p>
        );
    }

    const isMarketing = quotation.type === 'marketing';

    return (
        <div role="group" aria-label={t('quotations.document.readerButtons')} className="flex flex-col gap-4 rounded-xl bg-[#f4f6fa] p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-1">
                <p className="font-heading text-base font-bold">{isMarketing ? t('quotations.document.interested.title') : t('quotations.document.decide.title')}</p>
                <p className="text-[0.8125rem] text-[#5b6482]">
                    {isMarketing ? t('quotations.document.interested.hint') : t('quotations.document.decide.hint', { company: company?.name ?? '' })}
                </p>
            </div>
            <div aria-hidden="true" className="flex shrink-0 flex-wrap items-center gap-2">
                {isMarketing ? (
                    <span className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#000851] px-4 text-sm font-semibold text-white shadow-sm">
                        <SparklesIcon className="size-4 text-[#f8e1a0]" />
                        {t('quotations.document.interested.button')}
                    </span>
                ) : (
                    <>
                        <span className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#000851] px-4 text-sm font-semibold text-white shadow-sm">
                            <CircleCheckIcon className="size-4 text-[#1cb5e0]" />
                            {t('quotations.document.decide.accept')}
                        </span>
                        <span className="inline-flex h-10 items-center rounded-lg bg-white px-4 text-sm font-semibold ring-1 ring-[#d6dbe6]">{t('quotations.document.decide.decline')}</span>
                        <span className="inline-flex h-10 items-center gap-1.5 px-2 text-sm font-medium text-[#0b72a8]">
                            <MessageCircleQuestionIcon className="size-4" />
                            {t('quotations.document.decide.question')}
                        </span>
                    </>
                )}
            </div>
        </div>
    );
}
