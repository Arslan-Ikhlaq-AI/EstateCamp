import { ChequePhotoInput } from '@/Components/ChequeScheduleFields';
import { PAID_BY, PAID_BY_ICONS, proofLabels } from '@/Components/ExtraPaymentFields';
import { METHOD_ICONS } from '@/Components/FinanceBadges';
import { ChoiceField, MoneyField, TextareaField, TextField } from '@/Components/FormFields';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { Spinner } from '@/components/ui/spinner';
import { useCan } from '@/hooks/use-can';
import { todayIso } from '@/hooks/use-leasing-format';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link, router, useForm, usePage } from '@inertiajs/react';
import { BanIcon, ExternalLinkIcon, HandCoinsIcon, InfoIcon, ReceiptTextIcon, RotateCcwIcon, ShieldAlertIcon, Undo2Icon } from 'lucide-react';
import { useState } from 'react';
import StandingBadge from './StandingBadge';

/**
 * The routes and permission of each kind of extra payment.
 */
export const KINDS = {
    commission: { routes: 'commissions', permission: 'commissions.settle' },
    deposit: { routes: 'deposits', permission: 'deposits.settle' },
    extra_income: { routes: 'extra-incomes', permission: 'extra_income.settle' },
};

/**
 * What can become of a held deposit, in the order offered: given back to
 * the client, used for the last rent, or kept for a reason.
 */
export const DEPOSIT_ACTIONS = ['give_back', 'rent', 'keep'];

/**
 * The icon of each thing that can become of a deposit, by action and by
 * the settlement type it saves.
 */
export const DEPOSIT_ACTION_ICONS = { give_back: HandCoinsIcon, rent: ReceiptTextIcon, keep: ShieldAlertIcon };

const SETTLEMENT_TYPE_ICONS = { paid: HandCoinsIcon, rent: ReceiptTextIcon, kept: ShieldAlertIcon };

const SETTLEMENT_TYPE_TONES = {
    paid: 'bg-success/10 text-success',
    rent: 'bg-brand-cyan/10 text-brand-ink',
    kept: 'bg-warning/15 text-warning',
};

const KEEP_REASONS = ['damage', 'cleaning', 'bills', 'other'];

export const agreementHref = (agreement) => (agreement.type === 'contract' ? route('contracts.show', agreement.id) : route('rentals.show', agreement.id));

const roundMoney = (value) => Math.round(value * 100) / 100;

function SubmitButton({ processing, children }) {
    return (
        <Button type="submit" disabled={processing} className="self-end">
            {processing && <Spinner data-icon="inline-start" />}
            {children}
        </Button>
    );
}

function FormHeading({ title, description }) {
    return (
        <div>
            <h3 className="text-sm font-semibold">{title}</h3>
            {description && <p className="text-sm text-pretty text-muted-foreground">{description}</p>}
        </div>
    );
}

/**
 * Money left for later has arrived: the day, and how it was paid with its
 * proof: a photo of the cash receipt, a screenshot of the transfer, or a
 * cheque's details and both sides.
 */
function ReceiveForm({ record, onDone }) {
    const { t } = useTranslation();
    const form = useForm({ received_on: todayIso(), method: 'cash', cheque_number: '', bank_name: '', cheque_date: todayIso(), front_image: null, back_image: null });
    const { data, setData, errors, processing } = form;
    const bind = (field) => ({ id: `receive-${field}`, value: data[field], onChange: (value) => setData(field, value), error: errors[field] });
    const isCheque = data.method === 'cheque';
    const labels = proofLabels(t, data.method);
    const photo = (side) => ({
        id: `receive-${side}_image`,
        label: labels[side],
        required: true,
        file: data[`${side}_image`],
        onFile: (file) => setData(`${side}_image`, file),
        onRemove: () => setData(`${side}_image`, null),
        error: errors[`${side}_image`],
    });

    return (
        <form
            noValidate
            className="flex flex-col gap-3"
            onSubmit={(event) => {
                event.preventDefault();
                form.post(route(`${KINDS[record.kind].routes}.receive`, { record: record.id }), { preserveScroll: true, forceFormData: true, onSuccess: onDone });
            }}
        >
            <FormHeading title={t('extraPayments.receive.title')} description={t('extraPayments.receive.description')} />
            <div className="grid gap-3 sm:grid-cols-2">
                <ChoiceField
                    {...bind('method')}
                    // A photo belongs to the way it was paid: a receipt is not a transfer or a cheque.
                    onChange={(method) => setData((current) => ({ ...current, method, front_image: null, back_image: null }))}
                    label={t('extraPayments.payment.label')}
                    description={t(`extraPayments.payment.proofHint.${data.method}`)}
                    className="sm:col-span-2"
                    options={PAID_BY.map((value) => ({ value, label: t(`extraPayments.payment.${value === 'bank_transfer' ? 'bankTransfer' : value}`), icon: PAID_BY_ICONS[value] }))}
                />
                <TextField {...bind('received_on')} type="date" label={t('extraPayments.receive.fields.receivedOn')} max={todayIso()} />
                {isCheque && (
                    <>
                        <TextField {...bind('cheque_number')} label={t('extraPayments.payment.chequeNumber')} inputMode="numeric" inputClassName="font-mono" />
                        <TextField {...bind('bank_name')} label={t('extraPayments.payment.bank')} />
                        <TextField {...bind('cheque_date')} type="date" label={t('extraPayments.payment.chequeDate')} />
                    </>
                )}
                <ChequePhotoInput {...photo('front')} />
                {isCheque && <ChequePhotoInput {...photo('back')} />}
            </div>
            <SubmitButton processing={processing}>{t('extraPayments.receive.submit')}</SubmitButton>
        </form>
    );
}

/**
 * Saved photos as small tiles, each opening full size in a new tab.
 */
function PhotoTiles({ photos, className }) {
    return (
        <div className={cn('grid grid-cols-2 gap-3', className)}>
            {photos.map(({ key, url, label }) => (
                <a key={key} href={url} target="_blank" rel="noreferrer" className="group/proof flex flex-col gap-1">
                    <span className="overflow-hidden rounded-lg ring-1 ring-foreground/10 transition-opacity group-hover/proof:opacity-90">
                        <img src={url} alt={label} className="aspect-[2.2/1] w-full object-cover" />
                    </span>
                    <span className="text-xs text-muted-foreground">{label}</span>
                </a>
            ))}
        </div>
    );
}

/**
 * The photos proving how the money came, each opening full size.
 */
function ProofPhotos({ record }) {
    const { t } = useTranslation();
    const labels = proofLabels(t, record.method);
    const photos = [
        { key: 'front', url: record.frontImageUrl, label: labels.front },
        { key: 'back', url: record.backImageUrl, label: labels.back },
    ].filter(({ url }) => url);

    if (photos.length === 0) {
        return record.status === 'received' && record.kind !== 'extra_income' ? <p className="text-sm text-muted-foreground">{t('extraPayments.manage.noProof')}</p> : null;
    }

    return (
        <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{t(record.kind === 'deposit' ? 'extraPayments.deposit.receivedProof' : 'extraPayments.manage.proof')}</h3>
            <PhotoTiles photos={photos} />
        </div>
    );
}

/**
 * The labels of the photos proving money was paid out by `method`. A deposit
 * given back is proved by the receipt the client signed.
 */
function payOutLabels(t, method, isDeposit) {
    if (!isDeposit) {
        return proofLabels(t, method);
    }

    return { front: t(`extraPayments.deposit.giveBack.photos.${method}`), back: t('extraPayments.payment.photos.back') };
}

/**
 * Money paid out of the record: the day, how much, who to, how, a photo
 * proving it and why. For a deposit this is giving it back to the client,
 * and the photo is required.
 */
function PayOutForm({ record, currency, paidTo, onDone }) {
    // A camp boss pays money out of the company in cash only.
    const cashOnly = usePage().props.auth.paysOutInCashOnly;
    const payOutMethods = cashOnly ? ['cash'] : PAID_BY;
    const { t, formatMoney } = useTranslation();
    const isDeposit = record.kind === 'deposit';
    const form = useForm({ type: 'paid', settled_on: todayIso(), amount: record.remaining, paid_to: paidTo ?? '', method: 'cash', reference: '', notes: '', front_image: null, back_image: null });
    const { data, setData, errors, processing } = form;
    const bind = (field) => ({ id: `settle-${field}`, value: data[field], onChange: (value) => setData(field, value), error: errors[field] });
    const labels = payOutLabels(t, data.method, isDeposit);
    const photo = (side, required) => ({
        id: `settle-${side}_image`,
        label: labels[side],
        required,
        file: data[`${side}_image`],
        onFile: (file) => setData(`${side}_image`, file),
        onRemove: () => setData(`${side}_image`, null),
        error: errors[`${side}_image`],
    });

    return (
        <form
            noValidate
            className="flex flex-col gap-3"
            onSubmit={(event) => {
                event.preventDefault();
                form.post(route(`${KINDS[record.kind].routes}.settlements.store`, { record: record.id }), { preserveScroll: true, forceFormData: true, onSuccess: onDone });
            }}
        >
            {!isDeposit && <FormHeading title={t('extraPayments.settle.title')} description={t('extraPayments.settle.description')} />}
            <div className="grid gap-3 sm:grid-cols-2">
                <MoneyField
                    {...bind('amount')}
                    label={t(isDeposit ? 'extraPayments.deposit.giveBack.amount' : 'extraPayments.settle.fields.amount')}
                    currency={currency}
                    description={t('extraPayments.settle.fields.amountHint', { amount: formatMoney(record.remaining, currency) })}
                />
                <TextField {...bind('settled_on')} type="date" label={t(isDeposit ? 'extraPayments.deposit.giveBack.date' : 'extraPayments.settle.fields.settledOn')} max={todayIso()} />
                <TextField
                    {...bind('paid_to')}
                    className="sm:col-span-2"
                    dir="auto"
                    label={t(isDeposit ? 'extraPayments.deposit.giveBack.paidTo' : 'extraPayments.settle.fields.paidTo')}
                    placeholder={t('extraPayments.settle.fields.paidToPlaceholder')}
                />
                <ChoiceField
                    {...bind('method')}
                    onChange={(method) => setData((current) => ({ ...current, method, front_image: null, back_image: null }))}
                    label={t(isDeposit ? 'extraPayments.deposit.giveBack.method' : 'extraPayments.settle.fields.method')}
                    description={isDeposit ? t(`extraPayments.deposit.giveBack.proofHint.${data.method}`) : undefined}
                    className="sm:col-span-2"
                    options={payOutMethods.map((value) => ({ value, label: t(`leasing.methods.${value}`), icon: PAID_BY_ICONS[value] }))}
                />
                <ChequePhotoInput {...photo('front', isDeposit)} />
                {data.method === 'cheque' && <ChequePhotoInput {...photo('back', false)} />}
                <TextField
                    {...bind('reference')}
                    optional
                    className="sm:col-span-2"
                    label={t('extraPayments.settle.fields.reference')}
                    placeholder={t('extraPayments.settle.fields.referencePlaceholder')}
                />
                <TextareaField {...bind('notes')} optional rows={2} className="sm:col-span-2" label={t('extraPayments.settle.fields.notes')} />
            </div>
            <SubmitButton processing={processing}>{t(isDeposit ? 'extraPayments.deposit.giveBack.submit' : 'extraPayments.settle.submit')}</SubmitButton>
        </form>
    );
}

/**
 * What using `amount` of the deposit does to a contract's cheques still to
 * come, the last first: each it covers in full is no longer needed, the
 * one it covers in part is lowered.
 */
export function chequePlan(cheques, amount) {
    let left = roundMoney(Number(amount) || 0);
    const plan = [];

    for (const cheque of cheques) {
        if (left <= 0) {
            break;
        }

        const share = Math.min(left, cheque.amount);

        plan.push({ ...cheque, share, isCovered: share >= cheque.amount - 0.005, lowered: roundMoney(cheque.amount - share) });
        left = roundMoney(left - share);
    }

    return plan;
}

/**
 * The deposit pays the last rent: a contract's last cheques are cancelled
 * or lowered, a short-term rental gets a rent receipt paid by deposit.
 * Lists what will happen before it is saved.
 */
function RentForm({ record, currency, onDone }) {
    const { t, formatMoney, formatDate } = useTranslation();
    const max = record.rentUse?.max ?? 0;
    const form = useForm({ settled_on: todayIso(), amount: Math.min(record.remaining, max), notes: '' });
    const { data, setData, errors, processing } = form;
    const bind = (field) => ({ id: `rent-${field}`, value: data[field], onChange: (value) => setData(field, value), error: errors[field] });
    const cheques = record.rentUse?.cheques;
    const isContract = record.agreement?.type === 'contract';

    if (max <= 0) {
        return (
            <Alert>
                <InfoIcon />
                <AlertDescription>{t(isContract ? 'extraPayments.deposit.rent.noCheques' : 'extraPayments.deposit.rent.nothingOwed')}</AlertDescription>
            </Alert>
        );
    }

    const plan = cheques ? chequePlan(cheques, data.amount) : [];

    return (
        <form
            noValidate
            className="flex flex-col gap-3"
            onSubmit={(event) => {
                event.preventDefault();
                form.post(route('deposits.use-for-rent', { record: record.id }), { preserveScroll: true, onSuccess: onDone });
            }}
        >
            <div className="grid gap-3 sm:grid-cols-2">
                <MoneyField
                    {...bind('amount')}
                    label={t('extraPayments.deposit.rent.amount')}
                    currency={currency}
                    description={t('extraPayments.deposit.rent.amountHint', { amount: formatMoney(Math.min(record.remaining, max), currency) })}
                />
                <TextField {...bind('settled_on')} type="date" label={t('extraPayments.deposit.rent.date')} max={todayIso()} />
            </div>

            {isContract && plan.length > 0 && (
                <div className="flex flex-col gap-2">
                    <h3 className="text-sm font-semibold">{t('extraPayments.deposit.rent.plan')}</h3>
                    <ul className="flex flex-col divide-y rounded-lg border">
                        {plan.map((cheque) => (
                            <li key={cheque.id} className="flex items-start gap-3 px-3 py-2.5 text-sm">
                                <ReceiptTextIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand-cyan" />
                                <div className="min-w-0 flex-1">
                                    <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                                        <span className="font-medium">
                                            {t('extraPayments.deposit.rent.cheque', { sequence: cheque.sequence, date: formatDate(cheque.chequeDate) })}
                                        </span>
                                        <span className="tabular-nums">{formatMoney(cheque.amount, currency)}</span>
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                        {cheque.isCovered
                                            ? t(cheque.status === 'received' ? 'extraPayments.deposit.rent.coveredInHand' : 'extraPayments.deposit.rent.covered')
                                            : t('extraPayments.deposit.rent.lowered', { amount: formatMoney(cheque.lowered, currency) })}
                                    </p>
                                </div>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            <TextareaField {...bind('notes')} optional rows={2} label={t('extraPayments.settle.fields.notes')} />

            <Alert>
                <InfoIcon />
                <AlertDescription>
                    {t(isContract ? 'extraPayments.deposit.rent.contractNote' : record.agreement?.isOver ? 'extraPayments.deposit.rent.rentalEndedNote' : 'extraPayments.deposit.rent.rentalNote')}
                </AlertDescription>
            </Alert>
            <SubmitButton processing={processing}>{t('extraPayments.deposit.rent.submit')}</SubmitButton>
        </form>
    );
}

/**
 * The company keeps some of the deposit: how much, why, what for and an
 * optional photo, such as of the damage or the repair bill.
 */
function KeepForm({ record, currency, onDone }) {
    const { t, formatMoney } = useTranslation();
    const form = useForm({ type: 'kept', settled_on: todayIso(), amount: '', reason: 'damage', notes: '', front_image: null });
    const { data, setData, errors, processing } = form;
    const bind = (field) => ({ id: `keep-${field}`, value: data[field], onChange: (value) => setData(field, value), error: errors[field] });

    return (
        <form
            noValidate
            className="flex flex-col gap-3"
            onSubmit={(event) => {
                event.preventDefault();
                form.post(route('deposits.settlements.store', { record: record.id }), { preserveScroll: true, forceFormData: true, onSuccess: onDone });
            }}
        >
            <div className="grid gap-3 sm:grid-cols-2">
                <ChoiceField
                    {...bind('reason')}
                    label={t('extraPayments.deposit.keep.reason')}
                    className="sm:col-span-2"
                    options={KEEP_REASONS.map((value) => ({ value, label: t(`extraPayments.deposit.keep.reasons.${value}`) }))}
                />
                <MoneyField
                    {...bind('amount')}
                    label={t('extraPayments.deposit.keep.amount')}
                    currency={currency}
                    description={t('extraPayments.settle.fields.amountHint', { amount: formatMoney(record.remaining, currency) })}
                />
                <TextField {...bind('settled_on')} type="date" label={t('extraPayments.deposit.keep.date')} max={todayIso()} />
                <TextareaField
                    {...bind('notes')}
                    optional={data.reason !== 'other'}
                    rows={2}
                    className="sm:col-span-2"
                    label={t('extraPayments.deposit.keep.notes')}
                    placeholder={t('extraPayments.deposit.keep.notesPlaceholder')}
                />
                <ChequePhotoInput
                    id="keep-front_image"
                    label={t('extraPayments.deposit.keep.photo')}
                    file={data.front_image}
                    onFile={(file) => setData('front_image', file)}
                    onRemove={() => setData('front_image', null)}
                    error={errors.front_image}
                />
            </div>
            <p className="text-xs text-muted-foreground">{t('extraPayments.deposit.keep.note')}</p>
            <SubmitButton processing={processing}>{t('extraPayments.deposit.keep.submit')}</SubmitButton>
        </form>
    );
}

/**
 * What happens to a held deposit, as three large choices, then the form
 * for the one chosen.
 */
function DepositActions({ record, currency, paidTo, action, onAction, onDone }) {
    const { t } = useTranslation();

    return (
        <div className="flex flex-col gap-3">
            <FormHeading title={t('extraPayments.deposit.choose')} />
            <div role="radiogroup" aria-label={t('extraPayments.deposit.choose')} className="grid gap-2 sm:grid-cols-3">
                {DEPOSIT_ACTIONS.map((value) => {
                    const Icon = DEPOSIT_ACTION_ICONS[value];
                    const isChosen = action === value;

                    return (
                        <button
                            key={value}
                            type="button"
                            role="radio"
                            aria-checked={isChosen}
                            onClick={() => onAction(value)}
                            className={cn(
                                'flex items-start gap-2.5 rounded-xl border p-3 text-start transition-colors outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50',
                                isChosen && 'border-primary bg-primary/5 hover:bg-primary/5',
                            )}
                        >
                            <span
                                aria-hidden="true"
                                className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground', isChosen && 'bg-primary text-primary-foreground')}
                            >
                                <Icon className="size-4" />
                            </span>
                            <span className="flex min-w-0 flex-col gap-0.5">
                                <span className={cn('text-sm font-semibold', isChosen && 'text-primary')}>{t(`extraPayments.deposit.actions.${value}`)}</span>
                                <span className="text-xs text-pretty text-muted-foreground">{t(`extraPayments.deposit.actionHints.${value}`)}</span>
                            </span>
                        </button>
                    );
                })}
            </div>
            {action === 'give_back' && <PayOutForm key="give_back" record={record} currency={currency} paidTo={paidTo} onDone={onDone} />}
            {action === 'rent' && <RentForm key="rent" record={record} currency={currency} onDone={onDone} />}
            {action === 'keep' && <KeepForm key="keep" record={record} currency={currency} onDone={onDone} />}
        </div>
    );
}

/**
 * The heading of one settlement: what became of the money, and who it went
 * to when it was paid out.
 */
function settlementTitle(t, record, settlement) {
    if (record.kind !== 'deposit') {
        return settlement.paidTo ?? t(`leasing.methods.${settlement.method}`);
    }

    if (settlement.type === 'kept') {
        return t('extraPayments.deposit.types.keptFor', { reason: t(`extraPayments.deposit.keep.reasons.${settlement.reason ?? 'other'}`) });
    }

    if (settlement.type === 'rent') {
        return t('extraPayments.deposit.types.rent');
    }

    return settlement.paidTo ? t('extraPayments.deposit.types.paidTo', { name: settlement.paidTo }) : t('extraPayments.deposit.types.paid');
}

/**
 * The details under a settlement's heading: the day, how, any reference,
 * the payment it became and who entered it.
 */
function settlementLine(t, formatDate, settlement) {
    return [
        formatDate(settlement.settledOn),
        settlement.method && t(`leasing.methods.${settlement.method}`),
        settlement.reference,
        settlement.type === 'rent' && settlement.chequeCount > 0 && t('extraPayments.deposit.types.cheques', { count: settlement.chequeCount }),
        settlement.by && t('extraPayments.settlements.by', { name: settlement.by }),
    ]
        .filter(Boolean)
        .join(' · ');
}

/**
 * Each settlement so far with its proof, which can be taken back after a
 * second click. Taking back a deposit used for rent puts the cheques back.
 */
export function SettlementHistory({ record, currency, canSettle, onDone, title }) {
    const { t, formatDate, formatMoney } = useTranslation();
    const [undoing, setUndoing] = useState(null);

    const undo = (settlement) => {
        if (undoing !== settlement.id) {
            setUndoing(settlement.id);

            return;
        }

        router.delete(route(`${KINDS[record.kind].routes}.settlements.destroy`, { record: record.id, settlement: settlement.id }), {
            preserveScroll: true,
            onSuccess: onDone,
            onFinish: () => setUndoing(null),
        });
    };

    return (
        <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{title ?? t(record.kind === 'deposit' ? 'extraPayments.deposit.history' : 'extraPayments.settlements.title')}</h3>
            {record.settlements.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t(record.kind === 'deposit' ? 'extraPayments.deposit.historyEmpty' : 'extraPayments.settlements.empty')}</p>
            ) : (
                <ul className="flex flex-col divide-y rounded-lg border">
                    {record.settlements.map((settlement) => {
                        const Icon = record.kind === 'deposit' ? SETTLEMENT_TYPE_ICONS[settlement.type] : (METHOD_ICONS[settlement.method] ?? HandCoinsIcon);
                        const labels = payOutLabels(t, settlement.method, record.kind === 'deposit');
                        const photos = [
                            { key: 'front', url: settlement.frontImageUrl, label: settlement.type === 'kept' ? t('extraPayments.deposit.keep.photo') : labels.front },
                            { key: 'back', url: settlement.backImageUrl, label: labels.back },
                        ].filter(({ url }) => url);

                        return (
                            <li key={settlement.id} className="flex items-start gap-3 px-3 py-2.5">
                                <span
                                    aria-hidden="true"
                                    className={cn(
                                        'flex size-7 shrink-0 items-center justify-center rounded-lg',
                                        record.kind === 'deposit' ? SETTLEMENT_TYPE_TONES[settlement.type] : 'bg-muted text-muted-foreground',
                                    )}
                                >
                                    <Icon className="size-3.5" />
                                </span>
                                <div className="flex min-w-0 flex-1 flex-col gap-1">
                                    <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                                        <span dir="auto" className="font-medium">
                                            {settlementTitle(t, record, settlement)}
                                        </span>
                                        <span className="font-semibold tabular-nums">{formatMoney(settlement.amount, currency)}</span>
                                    </p>
                                    <p className="text-xs text-muted-foreground">{settlementLine(t, formatDate, settlement)}</p>
                                    {settlement.payment && (
                                        <Link
                                            href={settlement.payment.href}
                                            className="flex w-fit items-center gap-1 text-xs font-medium text-brand-ink underline-offset-4 hover:underline"
                                        >
                                            {t('extraPayments.deposit.types.payment', { number: settlement.payment.number })}
                                            <ExternalLinkIcon className="size-3" />
                                        </Link>
                                    )}
                                    {settlement.notes && (
                                        <p dir="auto" className="text-sm text-pretty text-muted-foreground">
                                            {settlement.notes}
                                        </p>
                                    )}
                                    {photos.length > 0 && <PhotoTiles photos={photos} className="mt-1 max-w-sm" />}
                                    {record.kind === 'deposit' && settlement.type === 'paid' && photos.length === 0 && (
                                        <p className="text-xs text-muted-foreground">{t('extraPayments.deposit.noReturnProof')}</p>
                                    )}
                                </div>
                                {canSettle && (
                                    <Button type="button" variant={undoing === settlement.id ? 'destructive' : 'ghost'} size="sm" onClick={() => undo(settlement)}>
                                        <Undo2Icon data-icon="inline-start" />
                                        {t(undoing === settlement.id ? 'extraPayments.settlements.confirmUndo' : 'extraPayments.settlements.undo')}
                                    </Button>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}

/**
 * Cancel a commission or deposit that will not be paid, or count it again.
 */
function StatusAction({ record, onDone }) {
    const { t } = useTranslation();
    const [isConfirming, setIsConfirming] = useState(false);
    const form = useForm({ cancelled: record.status !== 'cancelled' });
    const send = () => form.post(route(`${KINDS[record.kind].routes}.status`, { record: record.id }), { preserveScroll: true, onSuccess: onDone });

    if (record.status === 'cancelled') {
        return (
            <Button type="button" variant="outline" size="sm" disabled={form.processing} onClick={send}>
                <RotateCcwIcon data-icon="inline-start" />
                {t('extraPayments.manage.restore')}
            </Button>
        );
    }

    return (
        <Button type="button" variant={isConfirming ? 'destructive' : 'ghost'} size="sm" disabled={form.processing} onClick={() => (isConfirming ? send() : setIsConfirming(true))}>
            <BanIcon data-icon="inline-start" />
            {t(isConfirming ? 'extraPayments.manage.confirmCancel' : 'extraPayments.manage.cancel')}
        </Button>
    );
}

/**
 * When the agreement ends, beside its link: ended, or the day it ends.
 */
function agreementEnds(t, formatDate, agreement) {
    if (!agreement?.endsOn) {
        return null;
    }

    return t(agreement.isOver ? 'extraPayments.deposit.ended' : 'extraPayments.deposit.ends', { date: formatDate(agreement.endsOn) });
}

/**
 * Everything about one extra payment: where its money stands, how it
 * arrived and what became of it, with the forms to receive or settle it. A
 * held deposit is given back with proof, used for the last rent or kept;
 * `action` opens one of those straight away. People without the settle
 * permission see the figures and history only.
 */
export function ManageDialog({ record, description, currency, paidTo, action: initialAction = 'give_back', onClose }) {
    const { t, formatDate, formatMoney } = useTranslation();
    const can = useCan();
    const [action, setAction] = useState(initialAction);
    const canSettle = can(KINDS[record.kind].permission);
    const isDeposit = record.kind === 'deposit';
    const isAgreementMoney = record.kind !== 'extra_income';
    const isHeld = record.status === 'received' && record.remaining > 0;
    const received = record.receivedOn && t('extraPayments.manage.received', { date: formatDate(record.receivedOn), method: t(`leasing.methods.${record.method}`) });
    const cheque =
        record.chequeNumber && t('extraPayments.manage.cheque', { number: record.chequeNumber, bank: record.bankName, date: record.chequeDate ? formatDate(record.chequeDate) : '—' });
    const ends = agreementEnds(t, formatDate, record.agreement);
    const figures = isDeposit
        ? [
              ['amount', record.amount, 'extraPayments.deposit.figures.amount'],
              ['settled', record.settled, 'extraPayments.deposit.figures.settled'],
              ['remaining', record.remaining, 'extraPayments.deposit.figures.remaining'],
          ]
        : [
              ['amount', record.amount, 'extraPayments.manage.amount'],
              ['settled', record.settled, 'extraPayments.manage.settled'],
              ['remaining', record.remaining, 'extraPayments.manage.remaining'],
          ];

    return (
        <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle className="flex flex-wrap items-center gap-2">
                        {t('extraPayments.manage.title', { number: record.number })}
                        <StandingBadge standing={record.standing} />
                    </DialogTitle>
                    <DialogDescription>{description}</DialogDescription>
                </DialogHeader>

                <dl className="grid grid-cols-3 gap-3 rounded-lg border bg-muted/40 p-3">
                    {figures.map(([key, value, label]) => (
                        <div key={key} className="flex min-w-0 flex-col gap-0.5">
                            <dt className="text-xs text-muted-foreground">{t(label)}</dt>
                            <dd className={cn('truncate font-semibold tabular-nums', key === 'remaining' && isHeld && 'text-primary')}>{formatMoney(value, currency)}</dd>
                        </div>
                    ))}
                </dl>

                <div className="flex flex-col gap-0.5 text-sm text-muted-foreground">
                    <p>{received || t('extraPayments.notReceived')}</p>
                    {cheque && <p>{cheque}</p>}
                    {record.agreement && (
                        <p className="flex flex-wrap items-center gap-x-2">
                            <Link href={agreementHref(record.agreement)} className="flex w-fit items-center gap-1.5 font-medium text-brand-ink underline-offset-4 hover:underline">
                                {t('extraPayments.manage.openAgreement', { number: record.agreement.number })}
                                <ExternalLinkIcon className="size-3.5" />
                            </Link>
                            {ends && <span className={cn(record.agreement.isOver && isHeld && 'font-medium text-warning')}>· {ends}</span>}
                        </p>
                    )}
                </div>

                <ProofPhotos record={record} />

                {canSettle && record.status === 'pending' && <ReceiveForm record={record} onDone={onClose} />}
                {canSettle && isHeld && isDeposit && (
                    <DepositActions record={record} currency={currency} paidTo={paidTo} action={action} onAction={setAction} onDone={onClose} />
                )}
                {canSettle && isHeld && !isDeposit && <PayOutForm record={record} currency={currency} paidTo={paidTo} onDone={onClose} />}
                {record.status === 'received' && record.remaining <= 0 && (
                    <p className="text-sm font-medium text-success">{t(isDeposit ? 'extraPayments.deposit.closed' : 'extraPayments.manage.allSettled')}</p>
                )}
                {record.status === 'cancelled' && <p className="text-sm text-muted-foreground">{t('extraPayments.manage.cancelledNote')}</p>}

                <Separator />

                <SettlementHistory record={record} currency={currency} canSettle={canSettle} onDone={onClose} />

                {canSettle && isAgreementMoney && record.settled <= 0 && (
                    <div className="flex justify-end">
                        <StatusAction record={record} onDone={onClose} />
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}

/**
 * The row's Manage button and its dialog. `description` says whose money it
 * is; `paidTo` starts the pay-out form, such as a deposit's tenant.
 */
export default function ManageButton({ record, description, currency, paidTo }) {
    const { t } = useTranslation();
    const can = useCan();
    const [isOpen, setIsOpen] = useState(false);
    const canSettle = can(KINDS[record.kind].permission);

    return (
        <>
            <Button variant="outline" size="sm" aria-label={t('extraPayments.manage.openLabel', { number: record.number })} onClick={() => setIsOpen(true)}>
                {t(canSettle ? 'extraPayments.manage.open' : 'extraPayments.manage.details')}
            </Button>
            {isOpen && <ManageDialog record={record} description={description} currency={currency} paidTo={paidTo} onClose={() => setIsOpen(false)} />}
        </>
    );
}
