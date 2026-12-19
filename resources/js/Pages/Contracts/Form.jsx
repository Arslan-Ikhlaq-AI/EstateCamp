import ChequeScheduleFields, { ChequeCountPicker, ChequePlanCard, TermPicker } from '@/Components/ChequeScheduleFields';
import ExtraPaymentFields, { extraPaymentValues } from '@/Components/ExtraPaymentFields';
import { FormSection, MoneyField, TextareaField, TextField } from '@/Components/FormFields';
import FormShell from '@/Components/FormShell';
import RenterFields, { renterValues } from '@/Components/RenterFields';
import { VatSection, YearlyVatFields } from '@/Components/VatFields';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FieldGroup } from '@/components/ui/field';
import { useTranslation } from '@/hooks/use-translation';
import { addDays, chequePayload, emptyChequeEntry, initialChequeEntries, monthsBetween, planContractCheques, scheduleRows } from '@/lib/cheques';
import { contractVatYears, vatPayload, yearlyVatValues } from '@/lib/vat';
import { Head, Link, useForm } from '@inertiajs/react';
import { DetailList } from '@/Components/DetailCards';
import { ContractStatusBadge, PartyTypeBadge } from '@/Components/LeasingBadges';
import { BanknoteIcon, CalendarRangeIcon, CircleAlertIcon, DoorOpenIcon, FilePlusIcon, NotebookPenIcon, UserRoundIcon, UsersIcon, WalletCardsIcon } from 'lucide-react';
import { useState } from 'react';
import DocumentFields from '../Properties/Partials/DocumentFields';
import RentedSummary from './Partials/RentedSummary';
import { evenShares, paymentRange, shareRent, sleepsTotal, standardTotal } from './Partials/rent';
import UnitPicker from './Partials/UnitPicker';

const emptyDocument = () => ({
    id: null,
    document_type: 'signed_contract',
    title: '',
    document_number: '',
    issued_on: '',
    expires_on: '',
    notes: '',
    file: null,
    file_url: null,
});

/**
 * The client is a company or a person, one on file or a new one, as on the
 * short-term rental form. Line dates equal to the contract's are left blank
 * so they keep following the contract when its dates change; they are
 * filled back in on save. `prepared` is what ECScout filled in for a new
 * contract (see AssistantDraft); what it left out is as on an empty form.
 */
function initialData(contract, clientId, clients, idTypes, prepared, properties) {
    if (!contract && prepared) {
        const { new_client: newClient, ...given } = Object.fromEntries(Object.entries(prepared).filter(([, value]) => value !== null && value !== ''));
        const empty = initialData(null, null, clients, idTypes);

        return {
            ...empty,
            monthly_rent: standardTotal(prepared.lines, properties) ?? '',
            people_count: sleepsTotal(prepared.lines, properties) || '',
            ...given,
            new_client: { ...empty.new_client, ...newClient },
        };
    }

    if (!contract) {
        return {
            ...renterValues(clients, idTypes, clients.find((client) => client.id === clientId)?.type ?? 'company', clientId),
            ejari_number: '',
            start_date: '',
            end_date: '',
            payments_per_year: 12,
            people_count: '',
            payment_terms_days: 7,
            security_deposit: '',
            ...extraPaymentValues(),
            ...yearlyVatValues(),
            monthly_rent: '',
            signed_on: '',
            notes: '',
            lines: [],
            documents: [],
            cheques: {},
        };
    }

    const lines = contract.lines.map((line) => ({
        ...line,
        start_date: line.start_date === contract.start_date ? '' : line.start_date,
        end_date: line.end_date === contract.end_date ? '' : line.end_date,
        description: line.description ?? '',
    }));

    return {
        ...renterValues(clients, idTypes, contract.client.client_type, contract.client_id),
        ejari_number: contract.ejari_number ?? '',
        start_date: contract.start_date,
        end_date: contract.end_date,
        payments_per_year: contract.payments_per_year,
        people_count: contract.people_count,
        payment_terms_days: contract.payment_terms_days,
        security_deposit: contract.security_deposit ?? '',
        ...extraPaymentValues(contract.commission, contract.deposit),
        ...yearlyVatValues(contract.vat),
        monthly_rent: contract.monthly_rent,
        signed_on: contract.signed_on ?? '',
        notes: contract.notes ?? '',
        lines,
        cheques: initialChequeEntries(
            contract.cheques,
            planContractCheques({ start_date: contract.start_date, end_date: contract.end_date, payments_per_year: contract.payments_per_year, lines }),
        ),
        documents: contract.documents.map((document) => ({
            ...emptyDocument(),
            ...Object.fromEntries(Object.entries(document).map(([key, value]) => [key, value ?? ''])),
            id: document.id,
            file_url: document.file_url,
        })),
    };
}

/**
 * The contract being edited at a glance: its number and status, the client
 * with their contact details, the people added to it and what is owed.
 */
function ContractOverview({ contract, currency }) {
    const { t, formatMoney } = useTranslation();
    const { client } = contract;

    return (
        <Card>
            <CardHeader className="border-b">
                <CardTitle className="flex flex-wrap items-center gap-2">
                    {contract.contract_number}
                    <ContractStatusBadge status={contract.status} />
                </CardTitle>
                <CardDescription>{t('leasing.contracts.form.overview.description')}</CardDescription>
            </CardHeader>
            <CardContent>
                <DetailList
                    columns={3}
                    rows={[
                        {
                            label: t('leasing.contracts.form.fields.client'),
                            value: (
                                <span className="flex flex-wrap items-center gap-2">
                                    <Link href={route('clients.show', client.id)} className="text-brand-ink hover:underline" dir="auto">
                                        {client.name}
                                    </Link>
                                    <PartyTypeBadge type={client.client_type} />
                                </span>
                            ),
                        },
                        { label: t('leasing.clients.form.fields.contactPerson'), value: client.contact_person_name },
                        { label: t('leasing.clients.form.fields.phone'), value: client.phone },
                        { label: t('leasing.clients.form.fields.email'), value: client.email },
                        client.client_type === 'company'
                            ? { label: t('leasing.clients.form.fields.tradeLicense'), value: client.trade_license_number }
                            : { label: t(`leasing.idTypes.${client.id_type ?? 'passport'}`), value: client.id_number },
                        { label: t('leasing.contracts.form.overview.occupants'), value: t('leasing.contracts.form.overview.occupantsValue', { count: contract.occupants, people: contract.people_count }) },
                        { label: t('leasing.contracts.form.overview.balance'), value: formatMoney(contract.balance, currency) },
                    ]}
                />
            </CardContent>
        </Card>
    );
}

/**
 * One amount, or the least and most a payment comes to when they differ.
 */
function formatRange([least, most], formatMoney, currency) {
    return least === most ? formatMoney(least, currency) : `${formatMoney(least, currency)} – ${formatMoney(most, currency)}`;
}

/**
 * What the contract comes to, from its rent shared between its lines.
 */
function Summary({ data, lines, currency }) {
    const { t, formatMoney } = useTranslation();
    const monthly = lines.reduce((sum, line) => sum + (Number(line.monthly_rate) || 0), 0);
    const vat = lines.reduce((sum, line) => sum + ((Number(line.monthly_rate) || 0) * (Number(line.vat_rate) || 0)) / 100, 0);

    const rows = [
        { label: t('leasing.contracts.form.summary.monthly'), value: formatMoney(monthly, currency) },
        { label: t('leasing.contracts.form.summary.vat'), value: formatMoney(vat, currency) },
        {
            label: t('leasing.contracts.form.summary.perPayment', { count: Number(data.payments_per_year) }),
            value: formatRange(paymentRange(monthly + vat, data.payments_per_year), formatMoney, currency),
            strong: true,
        },
        { label: t('leasing.common.securityDeposit'), value: formatMoney(Number(data.security_deposit) || 0, currency) },
    ];

    return (
        <Card>
            <CardHeader className="border-b">
                <CardTitle>{t('leasing.contracts.form.summary.title')}</CardTitle>
                <CardDescription>{t('leasing.contracts.form.summary.description')}</CardDescription>
            </CardHeader>
            <CardContent>
                <dl className="flex flex-col gap-2 text-sm">
                    {rows.map((row) => (
                        <div key={row.label} className="flex items-center justify-between gap-3">
                            <dt className="text-muted-foreground">{row.label}</dt>
                            <dd className={row.strong ? 'font-semibold tabular-nums' : 'tabular-nums'}>{row.value}</dd>
                        </div>
                    ))}
                </dl>
            </CardContent>
        </Card>
    );
}

export default function Form({ contract, clientId, prepared = null, currency, clients, idTypes, documentTypes, properties, paymentsPerYear, banks }) {
    const { t, formatMoney } = useTranslation();
    const isEditing = contract !== null;
    const form = useForm(initialData(contract, clientId, clients, idTypes, prepared, properties));
    const { data, setData, errors, processing } = form;
    // The rent follows the chosen units' standard rent until it is typed, and the people what the rooms sleep.
    const [rentTyped, setRentTyped] = useState(isEditing || Boolean(prepared?.monthly_rent));
    const [peopleTyped, setPeopleTyped] = useState(isEditing || Boolean(prepared?.people_count));
    const isKept = Boolean(contract?.hasLockedCheques);
    const pricedLines = (values) => shareRent(values.lines, values.monthly_rent);
    const chequeRows = (values) => scheduleRows(planContractCheques({ ...values, lines: pricedLines(values) }), values.cheques, contract?.cheques ?? [], isKept);
    const rows = chequeRows(data);
    // Until units are chosen, the whole rent stands in for their shares.
    const vatYears = (values) => contractVatYears({ ...values, lines: values.lines.length > 0 ? pricedLines(values) : [{ monthly_rate: values.monthly_rent }] });
    const yearsOfVat = vatYears(data);
    const hasVatOnTop = yearsOfVat.some((year) => year.onTop > 0);
    const standard = standardTotal(data.lines, properties);
    const sleeps = sleepsTotal(data.lines, properties);
    const perYear = Number(data.payments_per_year) || 12;
    const monthlyRent = Number(data.monthly_rent) || 0;
    const [leastPayment, mostPayment] = paymentRange(
        pricedLines(data).reduce((sum, line) => sum + line.monthly_rate * (1 + (Number(line.vat_rate) || 0) / 100), 0),
        perYear,
    );
    // What each chosen unit is let at a month: the rent divided equally between them.
    const perUnit = evenShares(monthlyRent, data.lines.length)[0] ?? null;
    const isRoomsOnly = data.lines.every((line) => line.unit_type === 'room');
    const commissionBase = data.start_date && data.end_date > data.start_date ? monthlyRent * monthsBetween(data.start_date, addDays(data.end_date, 1)) : 0;
    const linesError = errors.lines ?? errors.status ?? Object.entries(errors).find(([key]) => key.startsWith('lines.'))?.[1];
    const patchCheque = (key, patch) =>
        setData((current) => ({ ...current, cheques: { ...current.cheques, [key]: { ...(current.cheques[key] ?? emptyChequeEntry()), ...patch } } }));
    const title = isEditing ? t('leasing.contracts.form.editTitle', { number: contract.contract_number }) : t('leasing.contracts.form.addTitle');

    const bind = (field) => ({ id: field, value: data[field], onChange: (value) => setData(field, value), error: errors[field] });

    const changeLines = (lines) =>
        setData((current) => ({
            ...current,
            lines,
            monthly_rent: rentTyped ? current.monthly_rent : (standardTotal(lines, properties) ?? current.monthly_rent),
            people_count: peopleTyped ? current.people_count : sleepsTotal(lines, properties) || current.people_count,
        }));

    const applyStandardRent = () => {
        setRentTyped(false);
        setData('monthly_rent', standard);
    };

    const updateDocument = (index, field, value) =>
        setData('documents', data.documents.map((document, position) => (position === index ? { ...document, [field]: value } : document)));

    const submit = () => {
        form.transform((values) => ({
            ...values,
            new_client: { ...values.new_client, client_type: values.client_type },
            lines: values.lines.map((line) => ({
                id: line.id,
                unit_type: line.unit_type,
                property_id: line.property_id,
                room_id: line.room_id,
                apartment_id: line.apartment_id,
                shop_id: line.shop_id,
                start_date: line.start_date || values.start_date,
                end_date: line.end_date || values.end_date,
            })),
            cheques: chequePayload(chequeRows(values), { withCollected: true }),
            ...vatPayload(values, vatYears(values)),
            ...(isEditing ? { _method: 'put' } : {}),
        }));

        form.post(isEditing ? route('contracts.update', contract.id) : route('contracts.store'), { preserveScroll: true, forceFormData: true });
    };

    return (
        <DashboardLayout>
            <Head title={title} />

            <FormShell
                breadcrumbs={[{ label: t('leasing.contracts.title'), href: route('contracts.index') }, { label: isEditing ? contract.contract_number : title }]}
                title={title}
                description={isEditing && contract.status === 'active' ? t('leasing.contracts.form.activeDescription') : t('leasing.contracts.form.description')}
                cancelHref={isEditing ? route('contracts.show', contract.id) : route('contracts.index')}
                submitLabel={isEditing ? t('leasing.common.saveChanges') : t('leasing.contracts.form.save')}
                processing={processing}
                onSubmit={submit}
                aside={
                    <>
                        <RentedSummary
                            lines={data.lines}
                            properties={properties}
                            clientName={data.client_mode === 'new' ? data.new_client.name : clients.find((client) => client.id === data.client_id)?.name}
                        />
                        <Summary data={data} lines={pricedLines(data)} currency={currency} />
                        <ChequePlanCard rows={rows} startDate={data.start_date} endDate={data.end_date} perYear={perYear} currency={currency} withCollected />
                    </>
                }
            >
                {isEditing && <ContractOverview contract={contract} currency={currency} />}

                {linesError && (
                    <Alert variant="destructive">
                        <CircleAlertIcon />
                        <AlertDescription>{linesError}</AlertDescription>
                    </Alert>
                )}

                <FormSection title={t('leasing.contracts.form.client.title')} icon={UserRoundIcon} description={t('leasing.contracts.form.client.description')}>
                    <FieldGroup className="grid gap-4 sm:grid-cols-2">
                        <RenterFields clients={clients} idTypes={idTypes} data={data} setData={setData} errors={errors} />
                        <TextField {...bind('ejari_number')} label={t('leasing.common.ejariNumber')} optional />
                        <TextField {...bind('signed_on')} type="date" label={t('leasing.contracts.form.fields.signedOn')} optional />
                    </FieldGroup>
                </FormSection>

                <FormSection title={t('leasing.contracts.form.terms.title')} icon={CalendarRangeIcon} description={t('leasing.contracts.form.terms.description')}>
                    <FieldGroup className="grid gap-4 sm:grid-cols-2">
                        <TextField {...bind('start_date')} type="date" label={t('leasing.common.startDate')} />
                        <TextField {...bind('end_date')} type="date" label={t('leasing.common.endDate')} />
                        <TermPicker startDate={data.start_date} endDate={data.end_date} onChange={(value) => setData('end_date', value)} />
                        <ChequeCountPicker
                            id="payments_per_year"
                            label={t('leasing.contracts.form.fields.paymentsPerYear')}
                            value={data.payments_per_year}
                            onChange={(value) => setData('payments_per_year', value)}
                            options={paymentsPerYear}
                            perCheque={leastPayment === mostPayment ? leastPayment : undefined}
                            currency={currency}
                            error={errors.payments_per_year}
                            className="sm:col-span-2"
                        />
                        <TextField
                            {...bind('payment_terms_days')}
                            type="number"
                            inputMode="numeric"
                            min={0}
                            label={t('leasing.contracts.form.fields.paymentTerms')}
                            description={t('leasing.contracts.form.paymentTermsHint')}
                        />
                    </FieldGroup>
                </FormSection>

                <FormSection title={t('leasing.contracts.form.picker.title')} icon={DoorOpenIcon} description={t('leasing.contracts.form.picker.description')}>
                    <div className="flex flex-col gap-4">
                        <UnitPicker properties={properties} lines={data.lines} onChange={changeLines} currency={currency} />
                    </div>
                </FormSection>

                <FormSection title={t('leasing.contracts.form.people.title')} icon={UsersIcon} description={t('leasing.contracts.form.people.description')}>
                    <FieldGroup className="grid gap-4 sm:grid-cols-2">
                        <TextField
                            id="people_count"
                            type="number"
                            inputMode="numeric"
                            min={Math.max(1, contract?.occupants ?? 0)}
                            label={t('leasing.contracts.form.people.field')}
                            value={data.people_count}
                            onChange={(value) => {
                                setPeopleTyped(true);
                                setData('people_count', value);
                            }}
                            error={errors.people_count}
                            description={sleeps > 0 ? t('leasing.contracts.form.people.sleeps', { count: sleeps }) : t('leasing.contracts.form.people.hint')}
                        />
                    </FieldGroup>
                </FormSection>

                <FormSection title={t('leasing.contracts.form.rent.title')} icon={BanknoteIcon} description={t('leasing.contracts.form.rent.description')}>
                    <FieldGroup className="grid gap-4 sm:grid-cols-2">
                        <MoneyField
                            id="monthly_rent"
                            label={t('leasing.contracts.form.rent.field')}
                            currency={currency}
                            suffix={t('leasing.common.perMonth')}
                            value={data.monthly_rent}
                            onChange={(value) => {
                                setRentTyped(true);
                                setData('monthly_rent', value);
                            }}
                            error={errors.monthly_rent}
                            description={
                                data.lines.length === 0
                                    ? t('leasing.contracts.form.rent.noUnits')
                                    : [
                                          t('leasing.contracts.form.rent.forUnits', { count: data.lines.length }),
                                          standard !== null && t('leasing.contracts.form.rent.standard', { amount: formatMoney(standard, currency) }),
                                      ]
                                          .filter(Boolean)
                                          .join(' ')
                            }
                        />
                        <dl className="flex flex-col justify-center gap-2 rounded-xl bg-muted/40 px-4 py-3 text-sm">
                            {data.lines.length > 1 && perUnit !== null && (
                                <div className="flex items-center justify-between gap-3">
                                    <dt className="text-muted-foreground">
                                        {t(isRoomsOnly ? 'leasing.contracts.form.rent.perRoom' : 'leasing.contracts.form.rent.perUnit')}
                                    </dt>
                                    <dd className="font-semibold tabular-nums">{formatMoney(perUnit, currency)}</dd>
                                </div>
                            )}
                            <div className="flex items-center justify-between gap-3">
                                <dt className="text-muted-foreground">{t('leasing.contracts.form.rent.perYear')}</dt>
                                <dd className="font-semibold tabular-nums">{formatMoney(monthlyRent * 12, currency)}</dd>
                            </div>
                            <div className="flex items-center justify-between gap-3">
                                <dt className="text-muted-foreground">
                                    {t('leasing.contracts.form.rent.perCheque')} · {t('leasing.contracts.form.rent.cheques', { count: perYear })}
                                </dt>
                                <dd className="font-semibold tabular-nums">{formatRange(paymentRange(monthlyRent, perYear), formatMoney, currency)}</dd>
                            </div>
                        </dl>
                        {rentTyped && standard !== null && standard !== monthlyRent && (
                            <Button type="button" variant="outline" size="sm" className="self-start sm:col-span-2" onClick={applyStandardRent}>
                                {t('leasing.contracts.form.rent.useStandard', { amount: formatMoney(standard, currency) })}
                            </Button>
                        )}
                    </FieldGroup>
                </FormSection>

                <VatSection>
                    <YearlyVatFields
                        data={data}
                        setData={setData}
                        errors={errors}
                        years={yearsOfVat}
                        currency={currency}
                        types={['none', 'percentage', 'amount', ...(hasVatOnTop || data.vat_type === 'on_top' ? ['on_top'] : [])]}
                    />
                </VatSection>

                <ExtraPaymentFields
                    data={data}
                    setData={setData}
                    errors={errors}
                    currency={currency}
                    commissionBase={commissionBase}
                    baseKey="onContract"
                    banks={banks}
                    commission={contract?.commission}
                    deposit={contract?.deposit}
                />

                <FormSection title={t('leasing.cheques.schedule.title')} icon={WalletCardsIcon} description={t('leasing.cheques.schedule.formDescription.received')}>
                    <ChequeScheduleFields
                        rows={rows}
                        startDate={data.start_date}
                        endDate={data.end_date}
                        direction="received"
                        enforce={false}
                        optional
                        withCollected
                        isKept={isKept}
                        onPatch={patchCheque}
                        errors={errors}
                        currency={currency}
                        banks={banks}
                        hint={t('leasing.contracts.form.chequesHint')}
                    />
                </FormSection>

                <FormSection
                    title={t('leasing.contracts.form.documents.title')}
                    description={t('leasing.contracts.form.documents.description')}
                    action={
                        <Button type="button" variant="outline" size="sm" onClick={() => setData('documents', [...data.documents, emptyDocument()])}>
                            <FilePlusIcon data-icon="inline-start" />
                            {t('propertyForm.documents.add')}
                        </Button>
                    }
                >
                    {data.documents.length === 0 ? (
                        <p className="text-sm text-muted-foreground">{t('leasing.contracts.form.documents.empty')}</p>
                    ) : (
                        <div className="flex flex-col gap-4">
                            {data.documents.map((document, index) => (
                                <DocumentFields
                                    key={document.id ?? `new-${index}`}
                                    index={index}
                                    document={document}
                                    documentTypes={documentTypes}
                                    errors={errors}
                                    onChange={(field, value) => updateDocument(index, field, value)}
                                    onRemove={() => setData('documents', data.documents.filter((_, position) => position !== index))}
                                />
                            ))}
                        </div>
                    )}
                </FormSection>

                <FormSection title={t('leasing.common.notes')} icon={NotebookPenIcon} description={t('leasing.common.notesDescription')}>
                    <TextareaField {...bind('notes')} label={t('leasing.common.notes')} rows={4} />
                </FormSection>
            </FormShell>
        </DashboardLayout>
    );
}
