import { ChoiceField } from '@/Components/FormFields';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { addMonths } from '@/hooks/use-leasing-format';
import { useTranslation } from '@/hooks/use-translation';
import { addDays } from '@/lib/cheques';
import { cn } from '@/lib/utils';
import { GiftIcon } from 'lucide-react';

/**
 * The most free months a landlord can give, as HeadLease::MAX_RENT_FREE_MONTHS.
 */
export const MAX_RENT_FREE_MONTHS = 12;

/**
 * The whole time a lease holds the property, the landlord's free months
 * included, and those free months on their own, as HeadLease works them
 * out: free months before the contract end the day before it starts; free
 * months after it start the day after it ends. Null without both dates.
 */
export function possessionPeriod(startDate, endDate, months, at) {
    if (!startDate || !endDate || endDate < startDate) {
        return null;
    }

    const count = Number(months) || 0;

    if (count < 1) {
        return { from: startDate, until: endDate, free: null };
    }

    if (at === 'start') {
        const from = addMonths(startDate, -count);

        return { from, until: endDate, free: { from, until: addDays(startDate, -1) } };
    }

    const until = addDays(addMonths(addDays(endDate, 1), count), -1);

    return { from: startDate, until, free: { from: addDays(endDate, 1), until } };
}

const daysBetween = (from, until) => Math.round((Date.parse(until) - Date.parse(from)) / 86400000) + 1;

/**
 * The free months a landlord gives on top of the contract (a grace
 * period): how many, whether they come before the contract starts or after
 * it ends, and a bar showing the free and paid parts of the time the
 * company holds the property. The rent and its cheques only cover the
 * contract. `startField` and `endField` name the contract's date fields.
 */
export default function RentFreeFields({ data, setData, errors, startField = 'start_date', endField = 'end_date', max = MAX_RENT_FREE_MONTHS, className }) {
    const { t, formatDate, formatNumber } = useTranslation();
    const months = Number(data.rent_free_months) || 0;
    const period = possessionPeriod(data[startField], data[endField], months, data.rent_free_at);
    const options = Array.from({ length: max + 1 }, (_, count) => count);

    const pickMonths = (count) =>
        setData((current) => ({ ...current, rent_free_months: count, rent_free_at: count > 0 ? current.rent_free_at || 'end' : null }));

    return (
        <div className={cn('flex flex-col gap-5', className)}>
            <Field data-invalid={errors.rent_free_months ? true : undefined}>
                <FieldLabel id="rent_free_months-label">
                    {t('leasing.rentFree.label')}
                    <span className="font-normal text-muted-foreground">({t('propertyForm.optional')})</span>
                </FieldLabel>
                <ToggleGroup
                    aria-labelledby="rent_free_months-label"
                    variant="outline"
                    spacing={1.5}
                    value={[String(months)]}
                    onValueChange={([next]) => next !== undefined && pickMonths(Number(next))}
                    className="grid w-full grid-cols-7 sm:grid-cols-13"
                >
                    {options.map((count) => (
                        <ToggleGroupItem
                            key={count}
                            value={String(count)}
                            aria-label={count === 0 ? t('leasing.rentFree.none') : t('leasing.rentFree.months', { count })}
                            className="h-10 w-full font-semibold tabular-nums aria-pressed:border-primary aria-pressed:bg-primary/5 aria-pressed:text-primary"
                        >
                            {count === 0 ? t('leasing.rentFree.noneShort') : formatNumber(count)}
                        </ToggleGroupItem>
                    ))}
                </ToggleGroup>
                {!errors.rent_free_months && <FieldDescription>{t('leasing.rentFree.hint')}</FieldDescription>}
                <FieldError>{errors.rent_free_months}</FieldError>
            </Field>

            {months > 0 && (
                <ChoiceField
                    id="rent_free_at"
                    label={t('leasing.rentFree.atLabel')}
                    value={data.rent_free_at}
                    onChange={(value) => setData('rent_free_at', value)}
                    options={['start', 'end'].map((at) => ({ value: at, label: t(`leasing.rentFree.at.${at}`) }))}
                    error={errors.rent_free_at}
                />
            )}

            {months > 0 && period?.free && <PossessionBar period={period} contractFrom={data[startField]} contractUntil={data[endField]} months={months} />}

            {months > 0 && period?.free && (
                <p className="text-[0.8125rem] text-muted-foreground">
                    {t('leasing.rentFree.summary', { from: formatDate(period.from), until: formatDate(period.until) })}
                </p>
            )}
        </div>
    );
}

/**
 * The time the company holds the property as one bar: the free months and
 * the paid contract side by side, each as long as the days it runs.
 */
export function PossessionBar({ period, contractFrom, contractUntil, months }) {
    const { t, formatDate } = useTranslation();
    const free = { key: 'free', ...period.free, label: t('leasing.rentFree.freePart', { count: months }) };
    const paid = { key: 'paid', from: contractFrom, until: contractUntil, label: t('leasing.rentFree.paidPart') };
    const parts = period.free.until < contractFrom ? [free, paid] : [paid, free];

    return (
        <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3">
            <div className="flex h-3 w-full gap-1 overflow-hidden rounded-full">
                {parts.map((part) => (
                    <span
                        key={part.key}
                        className={cn('h-full rounded-full', part.key === 'free' ? 'bg-success' : 'bg-primary')}
                        style={{ flexGrow: daysBetween(part.from, part.until), flexBasis: 0 }}
                    />
                ))}
            </div>
            <div className="flex flex-wrap justify-between gap-x-6 gap-y-2 text-xs">
                {parts.map((part) => (
                    <div key={part.key} className="flex flex-col gap-0.5">
                        <span className="flex items-center gap-1.5 font-semibold">
                            {part.key === 'free' ? <GiftIcon className="size-3.5 text-success" /> : <span className="size-2 rounded-full bg-primary" />}
                            {part.label}
                        </span>
                        <span className="text-muted-foreground tabular-nums">
                            {formatDate(part.from)} – {formatDate(part.until)}
                        </span>
                    </div>
                ))}
            </div>
        </div>
    );
}
