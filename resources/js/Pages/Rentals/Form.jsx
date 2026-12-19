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
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { todayIso } from '@/hooks/use-leasing-format';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { rentalVatYears, vatPayload, vatTypeOf, yearlyVatValues } from '@/lib/vat';
import { Head, useForm } from '@inertiajs/react';
import { BanknoteIcon, Building2Icon, CalendarRangeIcon, CheckIcon, ClockIcon, DoorOpenIcon, InfoIcon, LayersIcon, ListChecksIcon, LockIcon, UserRoundIcon, WalletIcon, XIcon } from 'lucide-react';
import { useState } from 'react';

const amount = (value) => Number.parseFloat(value) || 0;

/**
 * What a month costs: the rent with its VAT, as each monthly invoice charges it.
 */
const withVat = (rent, rate) => Math.round(rent * (1 + amount(rate) / 100) * 100) / 100;

/**
 * Quick picks offered when a property has more free rooms than this.
 */
const FIRST_ROOMS = [5, 10];

/**
 * The standard rent of the chosen rooms together, or '' when none has one.
 */
function standardRent(rooms) {
    const rents = rooms.map((room) => room.rent).filter((rent) => rent !== null);

    return rents.length > 0 ? rents.reduce((sum, rent) => sum + rent, 0) : '';
}

/**
 * What the renter pays now and every month after, until the rental is
 * ended, and what that comes to for each room. Any deposit is shown on its
 * own: it is not part of the rent.
 */
function AtAGlance({ data, vatRate, currency, isEdit, roomCount }) {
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
                    {roomCount > 1 && (
                        <div className="flex items-center justify-between gap-3">
                            <dt className="text-muted-foreground">{t('finance.rentals.form.summary.perRoom')}</dt>
                            <dd className="tabular-nums">{formatMoney(evenShares(rent, roomCount)[0], currency)}</dd>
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
 * A room to tap in or out of the rental.
 */
function RoomChoice({ room, isChosen, onToggle, currency }) {
    const { t, formatMoney } = useTranslation();

    return (
        <button
            type="button"
            aria-pressed={isChosen}
            onClick={onToggle}
            className={cn(
                'flex items-center gap-3 rounded-xl p-3 text-start ring-1 transition-shadow outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-3.5',
                isChosen ? 'bg-brand-cyan/[0.06] shadow-(--raised-shadow) ring-2 ring-brand-cyan' : 'bg-surface ring-foreground/10 hover:bg-accent',
            )}
        >
            <span
                className={cn(
                    'hidden size-9 shrink-0 items-center justify-center rounded-lg sm:flex',
                    isChosen ? 'bg-brand-cyan text-brand-navy' : 'bg-brand-cyan/10 text-brand-ink',
                )}
            >
                {isChosen ? <CheckIcon className="size-4" /> : <DoorOpenIcon className="size-4" />}
            </span>
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="flex items-center gap-1 truncate text-sm font-semibold">
                    {isChosen && <CheckIcon className="size-3.5 shrink-0 text-brand-ink sm:hidden" />}
                    {t('leasing.lines.roomName', { room: room.number })}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                    <span className="block sm:inline">{t('common.sleeps', { count: room.capacity })}</span>
                    <span className="hidden sm:inline"> · </span>
                    <span className="block sm:inline">{room.rent !== null ? formatMoney(room.rent, currency) : t('finance.rentals.form.rooms.noRate')}</span>
                </span>
            </span>
        </button>
    );
}

/**
 * Buttons that choose many rooms at once: all of them, the first few, or a
 * whole floor; and one that clears the choice.
 */
function QuickPicks({ rooms, roomIds, onRoomsChange }) {
    const { t } = useTranslation();
    const floors = [...new Set(rooms.map((room) => room.floor).filter((floor) => floor !== null))].sort((a, b) => a - b);
    const pick = (picked) => onRoomsChange(picked.map((room) => room.id));
    const isPicked = (picked) => picked.length === roomIds.length && picked.every((room) => roomIds.includes(room.id));

    const options = [
        { key: 'all', label: t('finance.rentals.form.rooms.quick.all', { count: rooms.length }), rooms, icon: ListChecksIcon },
        ...FIRST_ROOMS.filter((count) => count < rooms.length).map((count) => ({
            key: `first-${count}`,
            label: t('finance.rentals.form.rooms.quick.first', { count }),
            rooms: rooms.slice(0, count),
        })),
        ...(floors.length > 1
            ? floors.map((floor) => ({
                  key: `floor-${floor}`,
                  label: floor === 0 ? t('finance.rentals.form.rooms.quick.ground') : t('finance.rentals.form.rooms.quick.floor', { floor }),
                  rooms: rooms.filter((room) => room.floor === floor),
                  icon: LayersIcon,
              }))
            : []),
    ];

    return (
        <div role="group" aria-label={t('finance.rentals.form.rooms.quick.label')} className="flex flex-wrap items-center gap-2">
            {options.map((option) => (
                <Button
                    key={option.key}
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-pressed={isPicked(option.rooms)}
                    onClick={() => pick(option.rooms)}
                    className="aria-pressed:border-primary aria-pressed:bg-primary/5 aria-pressed:text-primary"
                >
                    {option.icon && <option.icon data-icon="inline-start" />}
                    {option.label}
                </Button>
            ))}
            {roomIds.length > 0 && (
                <Button type="button" variant="ghost" size="sm" onClick={() => onRoomsChange([])}>
                    <XIcon data-icon="inline-start" />
                    {t('finance.rentals.form.rooms.quick.clear')}
                </Button>
            )}
        </div>
    );
}

/**
 * The property's free rooms to tap, with a tab for each property and quick
 * picks for choosing many at once.
 */
function RoomPicker({ properties, propertyId, roomIds, onPropertyChange, onRoomsChange, error, currency }) {
    const { t } = useTranslation();
    const property = properties.find((item) => item.id === propertyId) ?? null;
    const toggle = (roomId) => onRoomsChange(roomIds.includes(roomId) ? roomIds.filter((id) => id !== roomId) : [...roomIds, roomId]);

    return (
        <Field data-invalid={error ? true : undefined}>
            <FieldLabel id="property_id-label">{t('finance.rentals.form.rooms.property')}</FieldLabel>
            <div role="tablist" aria-labelledby="property_id-label" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
                {properties.map((item) => {
                    const isCurrent = item.id === propertyId;

                    return (
                        <button
                            key={item.id}
                            type="button"
                            role="tab"
                            aria-selected={isCurrent}
                            onClick={() => onPropertyChange(item.id)}
                            className={cn(
                                'flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-start ring-1 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                                isCurrent ? 'bg-primary text-primary-foreground ring-primary' : 'bg-surface ring-foreground/10 hover:bg-accent',
                            )}
                        >
                            <Building2Icon className={cn('size-4 shrink-0', isCurrent ? 'text-brand-cyan' : 'text-muted-foreground')} />
                            <span className="flex flex-col leading-tight">
                                <span dir="auto" className="text-[0.8125rem] font-semibold whitespace-nowrap">
                                    {item.name}
                                </span>
                                <span className={cn('text-[0.6875rem] whitespace-nowrap', isCurrent ? 'text-white/70' : 'text-muted-foreground')}>
                                    {t('finance.rentals.form.rooms.free', { count: item.rooms.length })}
                                </span>
                            </span>
                        </button>
                    );
                })}
            </div>

            {property && (
                <>
                    <QuickPicks rooms={property.rooms} roomIds={roomIds} onRoomsChange={onRoomsChange} />
                    <div className="grid grid-cols-2 gap-2 sm:gap-2.5 xl:grid-cols-3">
                        {property.rooms.map((room) => (
                            <RoomChoice key={room.id} room={room} isChosen={roomIds.includes(room.id)} onToggle={() => toggle(room.id)} currency={currency} />
                        ))}
                    </div>
                </>
            )}

            {roomIds.length > 0 && !error && <p className="text-sm font-medium text-brand-ink">{t('finance.rentals.form.rooms.chosen', { count: roomIds.length })}</p>}
            <FieldError>{error}</FieldError>
        </Field>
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
 * Rent whole rooms to a company or a person for a stay of some months
 * without a contract, paid month by month with the first month paid now
 * unless left for later; or change a running rental's stay, start, rent,
 * commission and deposit.
 */
export default function Form({ rental, currency, defaults, clients, idTypes, properties, paymentMethods, banks }) {
    const { t, formatMoney } = useTranslation();
    const place = useRentalPlace();
    const isEdit = rental !== null;
    const [rentTyped, setRentTyped] = useState(isEdit);
    // The number of people follows what the chosen rooms sleep until it is typed.
    const [peopleTyped, setPeopleTyped] = useState(isEdit);
    const sleepsOf = (chosen) => chosen.reduce((sum, room) => sum + (room.capacity ?? 0), 0) || '';

    const form = useForm(
        isEdit
            ? { ...rental.form, security_deposit: rental.form.security_deposit || '', ...extraPaymentValues(rental.commission, rental.deposit), ...yearlyVatValues(rental.vat) }
            : {
                  ...renterValues(clients, idTypes, defaults?.client_type ?? 'company', defaults?.client_id ?? null),
                  property_id: defaults?.property_id ?? properties[0]?.id ?? null,
                  room_ids: defaults?.room_ids ?? [],
                  start_date: todayIso(),
                  monthly_rent: standardRent(properties.flatMap((property) => property.rooms).filter((room) => defaults?.room_ids?.includes(room.id))),
                  vat_rate: 0,
                  people_count: sleepsOf(properties.flatMap((property) => property.rooms).filter((room) => defaults?.room_ids?.includes(room.id))),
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
    const rooms = properties.find((property) => property.id === data.property_id)?.rooms ?? [];
    const bind = (field) => ({ id: field, value: data[field], onChange: (value) => setData(field, value), error: errors[field] });
    const roomsError = errors.room_ids ?? Object.entries(errors).find(([key]) => key.startsWith('room_ids.'))?.[1];
    const chosenRent = standardRent(rooms.filter((room) => data.room_ids.includes(room.id)));
    const paidNow = withVat(amount(data.monthly_rent), vatRate);
    const isPaidByCheque = data.payment_method === 'cheque';
    const isPaidByTransfer = data.payment_method === 'bank_transfer';
    const methodHint = { cash: 'cashHint', cheque: 'chequeHint' }[data.payment_method];

    const chooseRooms = (roomIds) =>
        setData((current) => ({
            ...current,
            room_ids: roomIds,
            monthly_rent: rentTyped ? current.monthly_rent : standardRent(rooms.filter((room) => roomIds.includes(room.id))),
            people_count: peopleTyped ? current.people_count : sleepsOf(rooms.filter((room) => roomIds.includes(room.id))),
        }));

    const chooseProperty = (propertyId) =>
        setData((current) => ({
            ...current,
            property_id: propertyId,
            room_ids: [],
            monthly_rent: rentTyped ? current.monthly_rent : '',
            people_count: peopleTyped ? current.people_count : '',
        }));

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
                aside={<AtAGlance data={data} vatRate={amount(vatRate)} currency={currency} isEdit={isEdit} roomCount={isEdit ? rental.rooms.length : data.room_ids.length} />}
            >
                {!isEdit && <RenterSection clients={clients} idTypes={idTypes} data={data} setData={setData} errors={errors} />}

                {!isEdit && (
                    <FormSection title={t('finance.rentals.form.rooms.title')} icon={DoorOpenIcon} description={t('finance.rentals.form.rooms.description')}>
                        {properties.length === 0 ? (
                            <Alert>
                                <InfoIcon />
                                <AlertDescription>{t('finance.rentals.form.rooms.none')}</AlertDescription>
                            </Alert>
                        ) : (
                            <RoomPicker
                                properties={properties}
                                propertyId={data.property_id}
                                roomIds={data.room_ids}
                                onPropertyChange={chooseProperty}
                                onRoomsChange={chooseRooms}
                                error={errors.property_id ?? roomsError}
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
