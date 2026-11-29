import { ChequePhotoInput, COMMON_BANKS } from '@/Components/ChequeScheduleFields';
import { ChoiceField, MoneyField, TextField } from '@/Components/FormFields';
import { Button } from '@/components/ui/button';
import { useTranslation } from '@/hooks/use-translation';
import { BanknoteIcon, CalendarOffIcon, CalendarPlusIcon, LandmarkIcon, ScrollTextIcon, XIcon } from 'lucide-react';
import { useId, useState } from 'react';

/**
 * The form values for how a lease's security deposit was paid, from what is
 * saved (the `deposit_*` details a lease sends). A new deposit starts as an
 * open cheque.
 */
export function depositPaymentValues(saved = null) {
    return {
        deposit_method: saved?.deposit_method ?? 'cheque',
        deposit_cheque_number: saved?.deposit_cheque_number ?? '',
        deposit_bank_name: saved?.deposit_bank_name ?? '',
        deposit_cheque_date: saved?.deposit_cheque_date ?? '',
        deposit_front_image: null,
        deposit_back_image: null,
        remove_deposit_front_image: false,
        remove_deposit_back_image: false,
    };
}

/**
 * The security deposit given to the landlord: its amount, then how it was
 * paid. Cash or a bank transfer takes a photo of the receipt or the
 * transfer. An open cheque takes its number, bank and photos, and has no
 * date unless one is added. `saved` holds the saved photos' addresses.
 */
export default function LeaseDepositFields({ data, setData, errors, currency, banks = [], saved = null }) {
    const { t } = useTranslation();
    const banksId = useId();
    const [isDated, setIsDated] = useState(() => Boolean(data.deposit_cheque_date));
    const hasDeposit = Number(data.security_deposit) > 0;
    const isCheque = data.deposit_method === 'cheque';
    const showsDate = isDated || Boolean(errors.deposit_cheque_date);
    // A saved photo belongs to the way it was paid: a receipt is not a cheque.
    const savedFront = (saved?.deposit_method === 'cheque') === isCheque ? saved?.deposit_front_image_url : null;
    const bind = (field) => ({ id: field, value: data[field], onChange: (value) => setData(field, value), error: errors[field] });
    const photo = (side, label) => ({
        id: `deposit_${side}_image`,
        label,
        file: data[`deposit_${side}_image`],
        url: side === 'front' ? savedFront : saved?.deposit_back_image_url,
        removed: data[`remove_deposit_${side}_image`],
        onFile: (file) => setData((current) => ({ ...current, [`deposit_${side}_image`]: file, [`remove_deposit_${side}_image`]: false })),
        onRemove: () => setData((current) => ({ ...current, [`deposit_${side}_image`]: null, [`remove_deposit_${side}_image`]: true })),
        error: errors[`deposit_${side}_image`],
    });

    return (
        <div className="flex flex-col gap-5">
            <MoneyField {...bind('security_deposit')} label={t('leasing.deposit.amount')} currency={currency} optional className="sm:max-w-64" />

            {hasDeposit && (
                <>
                    <ChoiceField
                        {...bind('deposit_method')}
                        label={t('leasing.deposit.paidBy')}
                        options={[
                            { value: 'cash', label: t('leasing.deposit.methods.cash'), icon: BanknoteIcon },
                            { value: 'bank_transfer', label: t('leasing.deposit.methods.bank_transfer'), icon: LandmarkIcon },
                            { value: 'cheque', label: t('leasing.deposit.methods.cheque'), icon: ScrollTextIcon },
                        ]}
                    />

                    {isCheque ? (
                        <div className="grid gap-4 motion-safe:animate-enter sm:grid-cols-2">
                            <datalist id={banksId}>
                                {[...new Set([...banks, ...COMMON_BANKS])].map((bank) => (
                                    <option key={bank} value={bank} />
                                ))}
                            </datalist>
                            <TextField
                                {...bind('deposit_cheque_number')}
                                label={t('leasing.cheques.fields.number')}
                                inputMode="numeric"
                                placeholder="000123"
                                inputClassName="font-mono"
                                optional
                            />
                            <TextField {...bind('deposit_bank_name')} label={t('leasing.cheques.fields.bank')} list={banksId} placeholder="Emirates NBD" optional />

                            {showsDate ? (
                                <div className="flex items-end gap-2 sm:col-span-2">
                                    <TextField {...bind('deposit_cheque_date')} type="date" label={t('leasing.cheques.fields.chequeDate')} className="flex-1 sm:max-w-64" />
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        onClick={() => {
                                            setIsDated(false);
                                            setData('deposit_cheque_date', '');
                                        }}
                                    >
                                        <XIcon data-icon="inline-start" />
                                        {t('leasing.deposit.removeDate')}
                                    </Button>
                                </div>
                            ) : (
                                <div className="flex flex-wrap items-center gap-3 rounded-xl bg-muted/50 px-4 py-3 ring-1 ring-foreground/[0.06] sm:col-span-2">
                                    <CalendarOffIcon className="size-4 shrink-0 text-muted-foreground" />
                                    <div className="flex min-w-0 flex-1 flex-col leading-tight">
                                        <span className="text-sm font-semibold">{t('leasing.deposit.openCheque')}</span>
                                        <span className="text-[0.8125rem] text-muted-foreground">{t('leasing.deposit.openHint')}</span>
                                    </div>
                                    <Button type="button" variant="outline" size="sm" onClick={() => setIsDated(true)}>
                                        <CalendarPlusIcon data-icon="inline-start" />
                                        {t('leasing.deposit.addDate')}
                                    </Button>
                                </div>
                            )}

                            <ChequePhotoInput {...photo('front', t('leasing.cheques.fields.front'))} />
                            <ChequePhotoInput {...photo('back', t('leasing.cheques.fields.back'))} />
                        </div>
                    ) : (
                        <ChequePhotoInput {...photo('front', t('leasing.deposit.receipt'))} className="motion-safe:animate-enter sm:max-w-sm" />
                    )}
                </>
            )}
        </div>
    );
}
