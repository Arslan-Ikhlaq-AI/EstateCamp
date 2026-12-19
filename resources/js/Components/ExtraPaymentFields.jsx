import { ChequePhotoInput } from '@/Components/ChequeScheduleFields';
import { ChoiceField, FormSection, MoneyField, TextField } from '@/Components/FormFields';
import { SingleVatFields } from '@/Components/VatFields';
import { FieldDescription, FieldGroup } from '@/components/ui/field';
import { Separator } from '@/components/ui/separator';
import { todayIso } from '@/hooks/use-leasing-format';
import { useTranslation } from '@/hooks/use-translation';
import { singleVatValues } from '@/lib/vat';
import { BanknoteIcon, ClockIcon, HandCoinsIcon, LandmarkIcon, ScrollTextIcon } from 'lucide-react';

const round2 = (value) => Math.round(value * 100) / 100;

/**
 * The ways money can be paid, each kept with a photo as proof.
 */
export const PAID_BY = ['cash', 'bank_transfer', 'cheque'];

export const PAID_BY_ICONS = { cash: BanknoteIcon, bank_transfer: LandmarkIcon, cheque: ScrollTextIcon };

/**
 * The label of each proof photo for money paid by `method`: the receipt,
 * the transfer screenshot, or the cheque's front and back.
 */
export function proofLabels(t, method) {
    return {
        front: t(`extraPayments.payment.photos.${{ cash: 'receipt', bank_transfer: 'transfer' }[method] ?? 'front'}`),
        back: t('extraPayments.payment.photos.back'),
    };
}

/**
 * How a saved commission or deposit was paid, as the form's choice. Money
 * that came another way, as older records did, has no choice and stays as it is.
 */
function paymentChoice(record) {
    if (!record) {
        return 'cash';
    }

    if (record.status === 'pending') {
        return 'later';
    }

    return PAID_BY.includes(record.method) ? record.method : null;
}

/**
 * No new photos, and nothing saved to remove, for one prefix.
 */
const noPhotos = (prefix) => ({
    [`${prefix}_front_image`]: null,
    [`${prefix}_back_image`]: null,
    [`remove_${prefix}_front_image`]: false,
    [`remove_${prefix}_back_image`]: false,
});

/**
 * The form values for an agreement's commission and deposit, from what is
 * saved. Cancelled ones start as nothing has been chosen, so saving leaves
 * them alone.
 */
export function extraPaymentValues(commission = null, deposit = null) {
    const chequeValues = (prefix, record) => ({
        [`${prefix}_cheque_number`]: record?.chequeNumber ?? '',
        [`${prefix}_bank_name`]: record?.bankName ?? '',
        [`${prefix}_cheque_date`]: record?.chequeDate ?? todayIso(),
    });
    const isPercentage = commission && commission.rate !== null;

    return {
        commission_type: commission ? (isPercentage ? 'percentage' : 'amount') : 'none',
        commission_rate: commission?.rate ?? '',
        commission_amount: commission && !isPercentage ? commission.amount : '',
        commission_payment: paymentChoice(commission),
        ...chequeValues('commission', commission),
        ...noPhotos('commission'),
        ...singleVatValues(commission?.vat, 'commission_'),
        deposit_payment: paymentChoice(deposit),
        ...chequeValues('deposit', deposit),
        ...noPhotos('deposit'),
    };
}

/**
 * Cash with a photo of the receipt, a bank transfer with a screenshot, a
 * cheque with its details and both sides photographed, or not paid yet.
 * `saved` is the record as saved: its photos show while the choice is the
 * way it was paid. A photo is needed for money newly paid, or paid another
 * way than before; one saved before photos were asked for may stay without.
 */
function PaymentChoice({ prefix, label, saved, data, setData, errors, banksId }) {
    const { t } = useTranslation();
    const field = (name) => `${prefix}_${name}`;
    const choice = data[field('payment')];
    const bind = (name) => ({ id: field(name), value: data[field(name)], onChange: (value) => setData(field(name), value), error: errors[field(name)] });
    const isSavedWay = saved && saved.status !== 'pending' && saved.method === choice;
    const isUnchanged = isSavedWay && saved.status === 'received';
    const labels = proofLabels(t, choice);

    // A photo belongs to the way it was paid: a receipt is not a transfer or a cheque.
    const choose = (method) => setData((current) => ({ ...current, [field('payment')]: method, ...noPhotos(prefix) }));

    const photo = (side) => {
        const url = isSavedWay ? saved[`${side}ImageUrl`] : null;
        const removed = data[`remove_${prefix}_${side}_image`];

        return {
            id: `${prefix}_${side}_image`,
            label: labels[side],
            required: saved?.status !== 'cancelled' && (!isUnchanged || Boolean(url && removed)),
            file: data[`${prefix}_${side}_image`],
            url,
            removed,
            onFile: (file) => setData((current) => ({ ...current, [`${prefix}_${side}_image`]: file, [`remove_${prefix}_${side}_image`]: false })),
            onRemove: () => setData((current) => ({ ...current, [`${prefix}_${side}_image`]: null, [`remove_${prefix}_${side}_image`]: true })),
            error: errors[`${prefix}_${side}_image`],
        };
    };

    return (
        <>
            <ChoiceField
                {...bind('payment')}
                onChange={choose}
                label={label}
                className="sm:col-span-2"
                description={PAID_BY.includes(choice) ? t(`extraPayments.payment.proofHint.${choice}`) : undefined}
                options={[
                    ...PAID_BY.map((value) => ({ value, label: t(`extraPayments.payment.${value === 'bank_transfer' ? 'bankTransfer' : value}`), icon: PAID_BY_ICONS[value] })),
                    { value: 'later', label: t('extraPayments.payment.later'), icon: ClockIcon },
                ]}
            />
            {choice === 'cheque' && (
                <div className="grid gap-4 motion-safe:animate-enter sm:col-span-2 sm:grid-cols-3">
                    <TextField {...bind('cheque_number')} label={t('extraPayments.payment.chequeNumber')} inputMode="numeric" inputClassName="font-mono" />
                    <TextField {...bind('bank_name')} label={t('extraPayments.payment.bank')} list={banksId} />
                    <TextField {...bind('cheque_date')} type="date" label={t('extraPayments.payment.chequeDate')} />
                    <div className="grid gap-4 sm:col-span-3 sm:grid-cols-2">
                        <ChequePhotoInput {...photo('front')} />
                        <ChequePhotoInput {...photo('back')} />
                    </div>
                </div>
            )}
            {(choice === 'cash' || choice === 'bank_transfer') && (
                <div className="motion-safe:animate-enter sm:col-span-2">
                    <ChequePhotoInput {...photo('front')} className="sm:max-w-sm" />
                </div>
            )}
        </>
    );
}

/**
 * The commission and security deposit on a contract or rental form. A
 * commission is a percentage of `commissionBase`, shown as it is worked
 * out, or an exact amount; each is paid in cash, by bank transfer or by
 * cheque, with a photo as proof, or left for later. `baseKey` says what
 * the base is: `onContract` or `onRental`.
 * `commission` and `deposit` are what is saved, when editing.
 */
export default function ExtraPaymentFields({ data, setData, errors, currency, commissionBase, baseKey, banks = [], commission = null, deposit = null }) {
    const { t, formatMoney } = useTranslation();
    const type = data.commission_type;
    const hasCommission = type !== 'none';
    const hasDeposit = Number(data.security_deposit) > 0;
    const worked = round2((commissionBase * Number(data.commission_rate)) / 100);
    const bind = (field) => ({ id: field, value: data[field], onChange: (value) => setData(field, value), error: errors[field] });

    return (
        <FormSection title={t('extraPayments.form.title')} icon={HandCoinsIcon} description={t('extraPayments.form.description')}>
            <datalist id="extra-payment-banks">
                {banks.map((bank) => (
                    <option key={bank} value={bank} />
                ))}
            </datalist>
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <ChoiceField
                    {...bind('commission_type')}
                    onChange={(value) => setData((current) => ({ ...current, commission_type: value, ...(value === 'none' ? { commission_vat_type: 'none' } : {}) }))}
                    label={t('extraPayments.form.commission.label')}
                    className="sm:col-span-2"
                    options={['none', 'percentage', 'amount'].map((value) => ({ value, label: t(`extraPayments.form.commission.${value}`) }))}
                />
                {type === 'percentage' && (
                    <div className="flex flex-col gap-1.5 sm:col-span-2">
                        <TextField {...bind('commission_rate')} type="number" min="0" max="100" step="0.01" inputMode="decimal" label={t('extraPayments.form.commission.rate')} className="sm:max-w-40" />
                        <FieldDescription>
                            {commissionBase > 0
                                ? t(`extraPayments.form.commission.${baseKey}`, { base: formatMoney(commissionBase, currency), amount: formatMoney(worked, currency) })
                                : t('extraPayments.form.commission.noBase')}
                        </FieldDescription>
                    </div>
                )}
                {type === 'amount' && <MoneyField {...bind('commission_amount')} label={t('extraPayments.form.commission.exact')} currency={currency} className="sm:col-span-2 sm:max-w-64" />}
                {hasCommission && (
                    <PaymentChoice
                        prefix="commission"
                        label={t('extraPayments.payment.label')}
                        saved={commission}
                        data={data}
                        setData={setData}
                        errors={errors}
                        banksId="extra-payment-banks"
                    />
                )}
                {hasCommission && (
                    <SingleVatFields
                        prefix="commission_"
                        data={data}
                        setData={setData}
                        errors={errors}
                        amount={type === 'percentage' ? worked : data.commission_amount}
                        currency={currency}
                        className="sm:col-span-2"
                    />
                )}
                {commission?.settled > 0 && (
                    <FieldDescription className="sm:col-span-2">{t('extraPayments.form.settled', { amount: formatMoney(commission.settled, currency) })}</FieldDescription>
                )}

                <Separator className="sm:col-span-2" />

                <MoneyField {...bind('security_deposit')} optional label={t('extraPayments.show.deposit')} currency={currency} className="sm:col-span-2 sm:max-w-64" />
                {hasDeposit && (
                    <PaymentChoice
                        prefix="deposit"
                        label={t('extraPayments.form.deposit.paidBy')}
                        saved={deposit}
                        data={data}
                        setData={setData}
                        errors={errors}
                        banksId="extra-payment-banks"
                    />
                )}
                {deposit?.settled > 0 && <FieldDescription className="sm:col-span-2">{t('extraPayments.form.settled', { amount: formatMoney(deposit.settled, currency) })}</FieldDescription>}
            </FieldGroup>
        </FormSection>
    );
}
