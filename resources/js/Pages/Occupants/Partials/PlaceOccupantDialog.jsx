import ActionDialog from '@/Components/ActionDialog';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { useTranslation } from '@/hooks/use-translation';
import { useForm } from '@inertiajs/react';
import AgreementPicker from './AgreementPicker';

/**
 * Putting one occupant on a running client contract or short-term rental,
 * or moving them to another. A full one can't be chosen; the server checks
 * the limit again on save.
 *
 * @param {{ person: { id: number, name: string, livesUnder: ?{ value: string } }, agreements: Array<object>, open: boolean, onOpenChange: (open: boolean) => void }} props
 */
export default function PlaceOccupantDialog({ person, agreements, open, onOpenChange }) {
    const { t } = useTranslation();
    const current = person.livesUnder?.value ?? null;
    const form = useForm({ agreement: current });

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={current ? t('leasing.occupants.place.changeTitle', { name: person.name }) : t('leasing.occupants.place.title', { name: person.name })}
            description={t('leasing.occupants.place.description')}
            submitLabel={current ? t('leasing.occupants.place.change') : t('leasing.occupants.place.submit')}
            processing={form.processing}
            className="sm:max-w-lg"
            onSubmit={() =>
                form.put(route('occupants.place', person.id), {
                    preserveScroll: true,
                    onSuccess: () => onOpenChange(false),
                })
            }
        >
            <Field data-invalid={form.errors.agreement ? true : undefined}>
                <FieldLabel htmlFor="agreement">{t('leasing.occupants.picker.field')}</FieldLabel>
                <AgreementPicker
                    agreements={agreements}
                    value={form.data.agreement}
                    onChange={(value) => form.setData('agreement', value)}
                    current={current}
                    invalid={Boolean(form.errors.agreement)}
                />
                {!form.errors.agreement && <FieldDescription>{t('leasing.occupants.picker.hint')}</FieldDescription>}
                <FieldError>{form.errors.agreement}</FieldError>
            </Field>
        </ActionDialog>
    );
}
