import { ChoiceField, SelectField, TextField } from '@/Components/FormFields';
import { useTranslation } from '@/hooks/use-translation';
import { Building2Icon, PlusIcon, UserIcon } from 'lucide-react';

const RENTER_ICONS = { company: Building2Icon, individual: UserIcon };

/**
 * The renter fields a form starts with: a company or a person, one already
 * on file when there is any of that type, otherwise a new one.
 * `clients` are `{ id, name, phone, type, idNumber }`.
 */
export function renterValues(clients, idTypes, clientType = 'company', clientId = null) {
    return {
        client_type: clientType,
        client_mode: clients.some((client) => client.type === clientType) ? 'existing' : 'new',
        client_id: clientId,
        new_client: {
            name: '',
            phone: '',
            contact_person_name: '',
            email: '',
            trade_license_number: '',
            tax_registration_number: '',
            id_type: idTypes[0] ?? null,
            id_number: '',
            nationality: '',
            address: '',
        },
    };
}

/**
 * Who rents and pays, shared by the short-term rental and contract forms:
 * "Rented by" a company or a person, then one already on file or a new
 * one. A new company needs its name and phone; a new person their name,
 * phone and ID. Rendered inside a two-column field grid.
 */
export default function RenterFields({ clients, idTypes, data, setData, errors }) {
    const { t } = useTranslation();
    const type = data.client_type;
    const onFile = clients.filter((client) => client.type === type);
    const setNew = (field, value) => setData('new_client', { ...data.new_client, [field]: value });
    const bindNew = (field) => ({
        id: `new_client_${field}`,
        value: data.new_client[field],
        onChange: (value) => setNew(field, value),
        error: errors[`new_client.${field}`],
    });

    const chooseType = (nextType) =>
        setData((current) => ({
            ...current,
            client_type: nextType,
            client_mode: clients.some((client) => client.type === nextType) ? 'existing' : 'new',
            client_id: clients.find((client) => client.id === current.client_id)?.type === nextType ? current.client_id : null,
        }));

    return (
        <>
            <ChoiceField
                id="client_type"
                label={t('finance.rentals.form.renter.type')}
                value={type}
                onChange={chooseType}
                options={['company', 'individual'].map((value) => ({ value, label: t(`leasing.partyTypes.${value}`), icon: RENTER_ICONS[value] }))}
                description={data.client_mode === 'new' ? t(`finance.rentals.form.renter.${type}Hint`) : undefined}
                error={errors.client_type ?? errors['new_client.client_type']}
                className="sm:col-span-2"
            />
            {onFile.length > 0 && (
                <ChoiceField
                    id="client_mode"
                    label={t(`finance.rentals.form.renter.choose.${type}`)}
                    value={data.client_mode}
                    onChange={(mode) => setData('client_mode', mode)}
                    options={[
                        { value: 'existing', label: t(`finance.rentals.form.renter.existing.${type}`), icon: RENTER_ICONS[type] },
                        { value: 'new', label: t(`finance.rentals.form.renter.new.${type}`), icon: PlusIcon },
                    ]}
                    error={errors.client_mode}
                    className="sm:col-span-2"
                />
            )}
            {data.client_mode === 'existing' ? (
                <SelectField
                    id="client_id"
                    label={t(`finance.rentals.form.renter.choose.${type}`)}
                    placeholder={t(`finance.rentals.form.renter.choosePlaceholder.${type}`)}
                    value={data.client_id}
                    onChange={(clientId) => setData('client_id', clientId)}
                    items={onFile.map((client) => ({
                        value: client.id,
                        label: [client.name, client.phone, type === 'individual' && client.idNumber].filter(Boolean).join(' · '),
                    }))}
                    error={errors.client_id}
                    className="sm:col-span-2"
                />
            ) : type === 'individual' ? (
                <>
                    <TextField {...bindNew('name')} label={t('finance.rentals.form.person.name')} dir="auto" />
                    <TextField {...bindNew('phone')} label={t('finance.rentals.form.phone')} type="tel" inputMode="tel" />
                    <ChoiceField
                        id="new_client_id_type"
                        label={t('finance.rentals.form.person.idType')}
                        value={data.new_client.id_type}
                        onChange={(idType) => setNew('id_type', idType)}
                        options={idTypes.map((idType) => ({ value: idType, label: t(`leasing.idTypes.${idType}`) }))}
                        error={errors['new_client.id_type']}
                    />
                    <TextField {...bindNew('id_number')} label={t('finance.rentals.form.person.idNumber')} inputClassName="font-mono" />
                    <TextField {...bindNew('nationality')} label={t('finance.rentals.form.person.nationality')} dir="auto" optional />
                    <TextField {...bindNew('email')} label={t('finance.rentals.form.email')} type="email" optional />
                </>
            ) : (
                <>
                    <TextField {...bindNew('name')} label={t('finance.rentals.form.company.name')} dir="auto" />
                    <TextField {...bindNew('phone')} label={t('finance.rentals.form.phone')} type="tel" inputMode="tel" />
                    <TextField {...bindNew('contact_person_name')} label={t('finance.rentals.form.contact')} dir="auto" optional />
                    <TextField {...bindNew('email')} label={t('finance.rentals.form.email')} type="email" optional />
                    <TextField {...bindNew('trade_license_number')} label={t('finance.rentals.form.company.license')} inputClassName="font-mono" optional />
                    <TextField
                        {...bindNew('tax_registration_number')}
                        label={t('finance.rentals.form.company.trn')}
                        inputMode="numeric"
                        inputClassName="font-mono"
                        description={t('finance.rentals.form.company.trnHint')}
                        optional
                    />
                    <TextField {...bindNew('address')} label={t('finance.rentals.form.company.address')} dir="auto" optional className="sm:col-span-2" />
                </>
            )}
        </>
    );
}
