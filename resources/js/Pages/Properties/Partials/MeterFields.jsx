import { TextField } from '@/Components/FormFields';
import { Button } from '@/components/ui/button';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { METER_KINDS } from './UtilityMetersPanel';

export const emptyMeter = (kind) => ({ id: null, kind, meter_number: '', account_number: '', provider: '', location: '' });

/**
 * The meters a property starts with: those saved, or one empty
 * electricity and one empty water meter to fill in. An empty one is not
 * saved.
 */
export function initialMeters(saved) {
    if (saved && saved.length > 0) {
        return saved.map((meter) => ({ ...emptyMeter(meter.kind), ...Object.fromEntries(Object.entries(meter).map(([key, value]) => [key, value ?? ''])), id: meter.id }));
    }

    return [emptyMeter('electricity'), emptyMeter('water')];
}

/**
 * Whether a meter has anything entered, so it will be saved.
 */
export const isFilledMeter = (meter) => meter.id !== null || ['meter_number', 'account_number', 'provider', 'location'].some((field) => String(meter[field] ?? '').trim() !== '');

/**
 * One meter's details in a small box: its number (needed), the account
 * the provider bills, the provider and where the meter is.
 */
function MeterBox({ meter, index, position, errors, onChange, onRemove }) {
    const { t, formatNumber } = useTranslation();
    const field = (name) => ({
        id: `meters-${index}-${name}`,
        value: meter[name],
        onChange: (value) => onChange({ [name]: value }),
        error: errors[`meters.${index}.${name}`],
        inputClassName: 'bg-surface',
    });

    return (
        <div className="flex flex-col gap-3 rounded-xl bg-muted/50 p-4 ring-1 ring-foreground/[0.06]">
            <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-muted-foreground">{t('propertyMeters.form.meterNumbered', { number: formatNumber(position) })}</span>
                <Button type="button" variant="ghost" size="icon-xs" onClick={onRemove} aria-label={t('propertyMeters.form.remove')} className="text-muted-foreground hover:text-destructive">
                    <Trash2Icon />
                </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
                <TextField {...field('meter_number')} label={t('propertyMeters.form.meterNumber')} inputClassName="bg-surface font-mono" required />
                <TextField {...field('account_number')} label={t('propertyMeters.form.accountNumber')} inputClassName="bg-surface font-mono" optional />
                <TextField {...field('provider')} label={t('propertyMeters.form.provider')} placeholder={t(`propertyMeters.form.providerPlaceholder.${meter.kind}`)} optional />
                <TextField {...field('location')} label={t('propertyMeters.form.location')} placeholder={t('propertyMeters.form.locationPlaceholder')} optional />
            </div>
        </div>
    );
}

/**
 * The property's electricity and water meters, side by side: each kind
 * lists its meters and adds another with its button. Every meter gets a
 * row on the payments page each month, for its bill to be paid.
 */
export default function MeterFields({ meters, onChange, errors }) {
    const { t } = useTranslation();
    const update = (index, change) => onChange(meters.map((meter, position) => (position === index ? { ...meter, ...change } : meter)));
    const remove = (index) => onChange(meters.filter((_, position) => position !== index));

    return (
        <div className="grid gap-5 lg:grid-cols-2">
            {Object.entries(METER_KINDS).map(([kind, look]) => {
                const indexes = meters.map((meter, index) => (meter.kind === kind ? index : null)).filter((index) => index !== null);

                return (
                    <section key={kind} className="flex flex-col gap-3">
                        <div className="flex items-center gap-3">
                            <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', look.tile)}>
                                <look.icon className="size-4.5" />
                            </span>
                            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                <h3 className="text-sm font-bold">{t(`propertyMeters.form.title.${kind}`)}</h3>
                                <p className="text-[0.8125rem] text-muted-foreground">{t('propertyMeters.form.count', { count: indexes.filter((index) => isFilledMeter(meters[index])).length })}</p>
                            </div>
                        </div>

                        {indexes.map((index, position) => (
                            <MeterBox
                                key={meters[index].id ?? `new-${index}`}
                                meter={meters[index]}
                                index={index}
                                position={position + 1}
                                errors={errors}
                                onChange={(change) => update(index, change)}
                                onRemove={() => remove(index)}
                            />
                        ))}

                        <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => onChange([...meters, emptyMeter(kind)])}>
                            <PlusIcon data-icon="inline-start" />
                            {t(`propertyMeters.form.add.${kind}`)}
                        </Button>
                    </section>
                );
            })}
        </div>
    );
}
