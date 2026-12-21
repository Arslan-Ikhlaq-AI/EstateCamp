import { ChequePhotoInput } from '@/Components/ChequeScheduleFields';
import ExtraPaymentFields, { extraPaymentValues, proofLabels } from '@/Components/ExtraPaymentFields';
import { METHOD_ICONS, useRentalPlace } from '@/Components/FinanceBadges';
import { ChoiceField, FormSection, MoneyField, TextField } from '@/Components/FormFields';
import FormShell from '@/Components/FormShell';
import RenterFields, { renterValues } from '@/Components/RenterFields';
import { VatSection, YearlyVatFields } from '@/Components/VatFields';
import { evenShares } from '@/Pages/Contracts/Partials/rent';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FieldGroup } from '@/components/ui/field';
import { todayIso } from '@/hooks/use-leasing-format';
import { useTranslation } from '@/hooks/use-translation';
import { rentalVatYears, vatPayload, vatTypeOf, yearlyVatValues } from '@/lib/vat';
import { Head, useForm } from '@inertiajs/react';
import { BanknoteIcon, CalendarRangeIcon, ClockIcon, DoorOpenIcon, InfoIcon, LockIcon, UserRoundIcon, WalletIcon } from 'lucide-react';
import { useState } from 'react';
import UnitPicker, { chosenUnits } from './Partials/UnitPicker';

const amount = (value) => Number.parseFloat(value) || 0;

/**
 * What a month costs: the rent with its VAT, as each monthly invoice charges it.
 */
const withVat = (rent, rate) => Math.round(rent * (1 + amount(rate) / 100) * 100) / 100;

/**
 * The VAT charged on a shop's rent, as on client contracts; homes are exempt.
 */
const SHOP_VAT_RATE = 5;

/**
 * The standard rent of the chosen units together, or '' when none has one.
 */
function standardRent(units) {
    const rents = units.map((unit) => unit.rent).filter((rent) => rent !== null);

    return rents.length > 0 ? rents.reduce((sum, rent) => sum + rent, 0) : '';
}

const isShopsOnly = (units) => units.length > 0 && units.every((unit) => unit.kind === 'shops');

/**
 * What the chosen units suggest for the rest of the form: their standard
 * rent, how many people they sleep (one for a shop) and the VAT, which only
 * a rental of nothing but shops is charged.
 */
function suggestedTerms(units) {
    return {
        monthly_rent: standardRent(units),
        people_count: units.reduce((sum, unit) => sum + (unit.capacity ?? 0), 0) || (isShopsOnly(units) ? 1 : ''),
        vat_rate: isShopsOnly(units) ? SHOP_VAT_RATE : 0,
    };
}

/**
 * What the renter pays now and every month after, until the rental is
 * ended, and what that comes to for each unit. Any deposit is shown on its
 * own: it is not part of the rent.
 */
function AtAGlance({ data, vatRate, currency, isEdit, unitCount, isRoomsOnly }) {
    const { t, formatMoney } = useTranslation();
    const rent = withVat(amount(data.monthly_rent), vatRate);
    const deposit = amount(data.security_deposit);
    const isPaidNow = !isEdit && data.first_payment === 'now';

    return (
        <Card>
            <CardHeader>
                <CardTitle>{t('finance.rentals.form.summary.title')}</CardTitle>
                <CardDescription>{t('finance.rentals.form.summary.description')}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
                <dl className="flex flex-col gap-1.5 rounded-xl bg-brand-cyan/[0.06] p-4 text-sm ring-1 ring-brand-cyan/15">
                    <div className="flex items-center justify-between gap-3">
                        <dt className="font-medium">{isPaidNow ? t('finance.rentals.form.summary.paidNow') : t('finance.rentals.form.summary.toMoveIn')}</dt>
                        <dd className="font-heading text-lg font-bold tabular-nums">{formatMoney(rent, currency)}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                        <dt className="text-muted-foreground">{t('finance.rentals.form.summary.everyMonth')}</dt>
                        <dd className="tabular-nums">{formatMoney(rent, currency)}</dd>
                    </div>
                    {vatRate > 0 && (
                        <div className="flex items-center justify-between gap-3">
                            <dt className="text-muted-foreground">{t('finance.rentals.form.summary.vatIncluded', { rate: vatRate })}</dt>
                            <dd className="tabular-nums">{formatMoney(rent - amount(data.monthly_rent), currency)}</dd>
                        </div>
                    )}
                    {isRoomsOnly && unitCount > 1 && (
                        <div className="flex items-center justify-between gap-3">
                            <dt className="text-muted-foreground">{t('finance.rentals.form.summary.perRoom')}</dt>
                            <dd className="tabular-nums">{formatMoney(evenShares(rent, unitCount)[0], currency)}</dd>
                        </div>
                    )}
                    {deposit > 0 && (
                        <div className="mt-1 flex items-center justify-between gap-3 border-t border-brand-cyan/15 pt-2.5">
                            <dt className="text-muted-foreground">{t('finance.rentals.form.deposit')}</dt>
                            <dd className="tabular-nums">{formatMoney(deposit, currency)}</dd>
                        </div>
                    )}
                </dl>

                <ul className="flex flex-col gap-2 text-[0.8125rem] text-pretty text-muted-foreground">
                    <li>{t('finance.rentals.form.summary.untilEnded')}</li>
                    <li>{t('finance.rentals.form.summary.grace')}</li>
                    <li>{t('finance.rentals.form.summary.partial')}</li>
                </ul>
            </CardContent>
        </Card>
    );
}

/**
 * Who rents and pays: a company or a person, one already on file or a new
 * one.
 */
function RenterSection({ clients, idTypes, data, setData, errors }) {
    const { t } = useTranslation();

    return (
        <FormSection title={t('finance.rentals.form.renter.title')} icon={UserRoundIcon} description={t('finance.rentals.form.renter.description')}>
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <RenterFields clients={clients} idTypes={idTypes} data={data} setData={setData} errors={errors} />
            </FieldGroup>
        </FormSection>
    );
}

/**
 * Rent whole rooms, apartments or shops to a company or a person without a
 * contract, paid month by month with the first month paid now
 * unless left for later; or change a running rental's stay, start, rent,
 * commission and deposit.
 */
export default function Form({ rental, currency, defaults, clients, idTypes, properties, paymentMethods, banks }) {
    const { t, formatMoney } = useTranslation();
    const place = useRentalPlace();
    const isEdit = rental !== null;
    const [rentTyped, setRentTyped] = useState(isEdit);
    // The number of people follows what the chosen units sleep until it is typed.
    const [peopleTyped, setPeopleTyped] = useState(isEdit);
    const propertyOf = (propertyId) => properties.find((item) => item.id === propertyId) ?? null;
    const opensOn = isEdit
        ? null
        : { property_id: defaults?.property_id ?? properties[0]?.id ?? null, room_ids: defaults?.room_ids ?? [], apartment_ids: defaults?.apartment_ids ?? [], shop_ids: defaults?.shop_ids ?? [] };

    const form = useForm(
        isEdit
            ? { ...rental.form, security_deposit: rental.form.security_deposit || '', ...extraPaymentValues(rental.commission, rental.deposit), ...yearlyVatValues(rental.vat) }
            : {
                  ...renterValues(clients, idTypes, defaults?.client_type ?? 'company', defaults?.client_id ?? null),
                  ...opensOn,
                  ...suggestedTerms(chosenUnits(propertyOf(opensOn.property_id), opensOn)),
                  start_date: todayIso(),
                  security_deposit: '',
                  ...extraPaymentValues(),
                  ...yearlyVatValues(),
                  first_payment: 'now',
                  payment_method: paymentMethods[0] ?? null,
                  payment_reference: '',
                  cheque_number: '',
                  bank_name: '',
                  cheque_date: todayIso(),
                  payment_front_image: null,
                  payment_back_image: null,
              },
    );
    const { data, setData, errors, processing } = form;
    const vatYears = rentalVatYears(data);
    const isVatOnTop = vatTypeOf(data, vatYears) === 'on_top';
    // VAT adds to the rent only when it is charged on top of it. Once rent has been paid, that stays as it is.
    const vatRate = isVatOnTop ? data.vat_rate : 0;
    const isRentLocked = isEdit && !rental.canChangeRent;
    const vatTypes = isRentLocked ? (Number(rental.form.vat_rate) > 0 ? ['on_top'] : ['none', 'percentage', 'amount']) : ['none', 'percentage', 'amount', 'on_top'];
    const title = isEdit ? t('finance.rentals.form.editTitle', { number: rental.number }) : t('finance.rentals.form.title');
    const units = isEdit ? [] : chosenUnits(propertyOf(data.property_id), data);
    const unitCount = isEdit ? rental.rooms.length + rental.apartments.length + rental.shops.length : units.length;
    const isRoomsOnly = isEdit ? unitCount === rental.rooms.length : units.every((unit) => unit.kind === 'rooms');
    const bind = (field) => ({ id: field, value: data[field], onChange: (value) => setData(field, value), error: errors[field] });
    const unitsError = Object.entries(errors).find(([key]) => /^(room|apartment|shop)_ids/.test(key))?.[1];
    const chosenRent = standardRent(units);
    const paidNow = withVat(amount(data.monthly_rent), vatRate);
    const isPaidByCheque = data.payment_method === 'cheque';
    const isPaidByTransfer = data.payment_method === 'bank_transfer';
    const methodHint = { cash: 'cashHint', cheque: 'chequeHint' }[data.payment_method];

    // Rent, people and VAT follow the units chosen until each is set by hand.
    const choose = (changes) =>
        setData((current) => {
            const next = { ...current, ...changes };
            const before = suggestedTerms(chosenUnits(propertyOf(current.property_id), current));
            const after = suggestedTerms(chosenUnits(propertyOf(next.property_id), next));
            const followsVat = current.vat_type === null && Number(current.vat_rate) === before.vat_rate;

            return {
                ...next,
                monthly_rent: rentTyped ? current.monthly_rent : after.monthly_rent,
                people_count: peopleTyped ? current.people_count : after.people_count,
                vat_rate: followsVat ? after.vat_rate : current.vat_rate,
            };
        });

    // A photo belongs to the way it was paid: a receipt is not a transfer or a cheque.
    const choosePaymentMethod = (method) =>
        setData((current) => ({
            ...current,
            payment_method: method,
            payment_reference: method === 'bank_transfer' ? current.payment_reference : '',
            payment_front_image: null,
            payment_back_image: null,
        }));

    const paymentPhoto = (side) => ({
        id: `payment_${side}_image`,
        label: proofLabels(t, data.payment_method)[side],
        required: true,
        file: data[`payment_${side}_image`],
        onFile: (file) => setData(`payment_${side}_image`, file),
        onRemove: () => setData(`payment_${side}_image`, null),
        error: errors[`payment_${side}_image`],
    });

    const typeRent = (value) => {
        setRentTyped(true);
        setData('monthly_rent', value);
    };

    // Photos of how the commission or deposit was paid only travel by POST, so a change posts as a PUT.
    const submit = () => {
        form.transform((values) => ({ ...values, vat_rate: vatRate, ...vatPayload(values, vatYears), ...(isEdit ? { _method: 'put' } : {}) }));
        form.post(isEdit ? route('rentals.update', rental.id) : route('rentals.store'));
    };

    return (
        <DashboardLayout>
            <Head title={title} />

            <FormShell
                breadcrumbs={[{ label: t('nav.tenants') }, { label: t('finance.rentals.title'), href: route('rentals.index') }, { label: title }]}
                title={title}
                description={isEdit ? [rental.tenant?.name, place(rental), rental.property?.name].filter(Boolean).join(' · ') : t('finance.rentals.form.description')}
                cancelHref={isEdit ? route('rentals.show', rental.id) : route('rentals.index')}
                submitLabel={isEdit ? t('finance.rentals.form.saveChanges') : t('finance.rentals.form.save')}
                processing={processing}
                onSubmit={submit}
                aside={<AtAGlance data={data} vatRate={amount(vatRate)} currency={currency} isEdit={isEdit} unitCount={unitCount} isRoomsOnly={isRoomsOnly} />}
            >
                {!isEdit && <RenterSection clients={clients} idTypes={idTypes} data={data} setData={setData} errors={errors} />}

                {!isEdit && (
                    <FormSection title={t('finance.rentals.form.units.title')} icon={DoorOpenIcon} description={t('finance.rentals.form.units.description')}>
                        {properties.length === 0 ? (
                            <Alert>
                                <InfoIcon />
                                <AlertDescription>{t('finance.rentals.form.units.none')}</AlertDescription>
                            </Alert>
                        ) : (
                            <UnitPicker
                                properties={properties}
                                propertyId={data.property_id}
                                data={data}
                                onPropertyChange={(propertyId) => choose({ property_id: propertyId, room_ids: [], apartment_ids: [], shop_ids: [] })}
                                onChange={(field, ids) => choose({ [field]: ids })}
                                error={errors.property_id ?? unitsError}
                                currency={currency}
                            />
                        )}
                    </FormSection>
                )}

                <FormSection title={t('finance.rentals.form.terms.title')} icon={CalendarRangeIcon} description={t('finance.rentals.form.terms.description')}>
                    {isEdit && !rental.canChangeRent && (
                        <Alert className="mb-4">
                            <LockIcon />
                            <AlertDescription>{t('finance.rentals.form.terms.locked')}</AlertDescription>
                        </Alert>
                    )}
                    <FieldGroup className="grid gap-4 sm:grid-cols-2">
                        <TextField {...bind('start_date')} type="date" label={t('finance.rentals.form.startDate')} disabled={isEdit && !rental.canChangeRent} />
                        <MoneyField
                            {...bind('monthly_rent')}
                            onChange={typeRent}
                            label={t('finance.rentals.form.monthlyRent')}
                            currency={currency}
                            suffix={t('finance.rentals.form.perMonth')}
                            description={chosenRent !== '' ? t('finance.rentals.form.rentHint', { amount: formatMoney(chosenRent, currency) }) : undefined}
                        />
                        <TextField
                            {...bind('people_count')}
                            onChange={(value) => {
                                setPeopleTyped(true);
                                setData('people_count', value);
                            }}
                            type="number"
                            inputMode="numeric"
                            min={Math.max(1, rental?.occupants ?? 0)}
                            label={t('finance.rentals.form.people')}
                            description={t('finance.rentals.form.peopleHint')}
                        />
                    </FieldGroup>
                </FormSection>

                <VatSection>
                    <YearlyVatFields data={data} setData={setData} errors={errors} years={vatYears} currency={currency} types={vatTypes}>
                        {isVatOnTop && (
                            <TextField
                                {...bind('vat_rate')}
                                type="number"
                                inputMode="decimal"
                                min={0}
                                max={100}
                                step="0.01"
                                label={t('vat.form.percentage')}
                                disabled={isRentLocked}
                                className="sm:max-w-40"
                            />
                        )}
                    </YearlyVatFields>
                </VatSection>

                <ExtraPaymentFields
                    data={data}
                    setData={setData}
                    errors={errors}
                    currency={currency}
                    commissionBase={amount(data.monthly_rent)}
                    baseKey="onRental"
                    banks={banks}
                    commission={rental?.commission}
                    deposit={rental?.deposit}
                />

                {!isEdit && (
                    <FormSection title={t('finance.rentals.form.payment.title')} icon={BanknoteIcon} description={t('finance.rentals.form.payment.description')}>
                        <FieldGroup className="grid gap-4 sm:grid-cols-2">
                            <ChoiceField
                                id="first_payment"
                                label={t('finance.rentals.form.payment.when')}
                                value={data.first_payment}
                                onChange={(when) => setData('first_payment', when)}
                                options={[
                                    { value: 'now', label: t('finance.rentals.form.payment.now'), icon: WalletIcon },
                                    { value: 'later', label: t('finance.rentals.form.payment.later'), icon: ClockIcon },
                                ]}
                                description={
                                    data.first_payment === 'now'
                                        ? t(`finance.rentals.form.payment.${isPaidByCheque ? 'cheque' : 'paid'}RentOnly`, { amount: formatMoney(paidNow, currency) })
                                        : t('finance.rentals.form.payment.laterHint')
                                }
                                error={errors.first_payment}
                                className="sm:col-span-2"
                            />
                            {data.first_payment === 'now' && (
                                <>
                                    <ChoiceField
                                        id="payment_method"
                                        label={t('finance.rentals.payment.method')}
                                        value={data.payment_method}
                                        onChange={choosePaymentMethod}
                                        options={paymentMethods.map((method) => ({ value: method, label: t(`leasing.methods.${method}`), icon: METHOD_ICONS[method] }))}
                                        description={methodHint && t(`finance.rentals.form.payment.${methodHint}`)}
                                        error={errors.payment_method}
                                        className="sm:col-span-2"
                                    />
                                    {isPaidByCheque && (
                                        <>
                                            <TextField {...bind('cheque_number')} label={t('leasing.cheques.fields.number')} inputClassName="font-mono" inputMode="numeric" />
                                            <TextField {...bind('bank_name')} label={t('leasing.cheques.fields.bank')} list="rental-cheque-banks" />
                                            <TextField {...bind('cheque_date')} type="date" label={t('leasing.cheques.fields.chequeDate')} />
                                            <datalist id="rental-cheque-banks">
                                                {banks.map((bank) => (
                                                    <option key={bank} value={bank} />
                                                ))}
                                            </datalist>
                                            <div className="grid gap-4 motion-safe:animate-enter sm:col-span-2 sm:grid-cols-2">
                                                <ChequePhotoInput {...paymentPhoto('front')} />
                                                <ChequePhotoInput {...paymentPhoto('back')} />
                                            </div>
                                        </>
                                    )}
                                    {isPaidByTransfer && (
                                        <TextField
                                            {...bind('payment_reference')}
                                            label={t('finance.rentals.payment.reference')}
                                            placeholder={t('finance.rentals.form.payment.referencePlaceholder')}
                                            optional
                                            className="sm:col-span-2"
                                        />
                                    )}
                                    {!isPaidByCheque && data.payment_method && (
                                        <div className="motion-safe:animate-enter sm:col-span-2">
                                            <ChequePhotoInput {...paymentPhoto('front')} className="sm:max-w-sm" />
                                        </div>
                                    )}
                                </>
                            )}
                        </FieldGroup>
                    </FormSection>
                )}
            </FormShell>
        </DashboardLayout>
    );
}
