import { ChequePhotoInput } from '@/Components/ChequeScheduleFields';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';

/**
 * No new proof photos, and nothing saved to remove.
 */
export const noProofPhotos = () => ({
    payment_front_image: null,
    payment_back_image: null,
    remove_payment_front_image: false,
    remove_payment_back_image: false,
});

/**
 * The photos proving a maintenance bill was paid by `method`: the receipt
 * the vendor signed (cash), the transfer screenshot, the card slip, or both
 * sides of the cheque. `saved` holds the photos on file (`{ front, back }`
 * links), shown while the payment is the one saved (`isNewPayment` unset).
 * A photo is needed for money newly paid or paid another way, or when a
 * saved one is removed; one saved before proof was asked for may stay without.
 */
export default function PaymentProofFields({ idPrefix, method, data, setData, errors, saved = null, isNewPayment = true, className }) {
    const { t } = useTranslation();

    if (!method) {
        return null;
    }

    const photo = (side) => {
        const url = isNewPayment ? null : (saved?.[side] ?? null);
        const removed = data[`remove_payment_${side}_image`];

        return {
            id: `${idPrefix}-payment-${side}-image`,
            label: t(`maintenance.proof.photos.${side === 'back' ? 'back' : method}`),
            required: isNewPayment || Boolean(url && removed),
            file: data[`payment_${side}_image`],
            url,
            removed,
            onFile: (file) => setData((current) => ({ ...current, [`payment_${side}_image`]: file, [`remove_payment_${side}_image`]: false })),
            onRemove: () => setData((current) => ({ ...current, [`payment_${side}_image`]: null, [`remove_payment_${side}_image`]: true })),
            error: errors[`payment_${side}_image`],
        };
    };

    return (
        <div className={cn('flex flex-col gap-3 rounded-xl bg-muted/40 p-3 ring-1 ring-foreground/5', className)}>
            <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">{t('maintenance.proof.title')}</span>
                <span className="text-xs text-muted-foreground">{t(`maintenance.proof.hint.${method}`)}</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
                <ChequePhotoInput {...photo('front')} />
                {method === 'cheque' && <ChequePhotoInput {...photo('back')} />}
            </div>
        </div>
    );
}
