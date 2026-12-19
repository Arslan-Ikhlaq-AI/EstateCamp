import { ChoiceField, FormSection, MoneyField, TextField } from '@/Components/FormFields';
import { todayIso, useLeasingFormat } from '@/hooks/use-leasing-format';
import { useTranslation } from '@/hooks/use-translation';
import { vatShare, vatTypeOf, vatYearRows } from '@/lib/vat';
import { PercentIcon } from 'lucide-react';

/**
 * The VAT percentage, 5 until it is changed.
 */
function PercentageField({ id, value, onChange, error }) {
    const { t } = useTranslation();

    return (
        <TextField
            id={id}
            type="number"
            inputMode="decimal"
            min={0}
            max={100}
            step="0.01"
            label={t('vat.form.percentage')}
            value={value}
            onChange={onChange}
            error={error}
            className="sm:max-w-40"
        />
    );
}

/**
 * The optional VAT inside one payment of `amount`: none, a percentage of it,
 * shown as it is worked out, or an exact amount. `prefix` names its fields
 * when they share a form, such as `commission_`.
 */
export function SingleVatFields({ prefix = '', data, setData, errors, amount, currency, className }) {
    const { t, formatMoney } = useTranslation();
    const field = (name) => `${prefix}${name}`;
    const bind = (name) => ({ id: field(name), value: data[field(name)], onChange: (value) => setData(field(name), value), error: errors[field(name)] });
    const type = data[field('vat_type')];

    return (
        <div className={className}>
            <div className="flex flex-col gap-4">
                <ChoiceField
                    {...bind('vat_type')}
                    label={t('vat.form.label')}
                    options={['none', 'percentage', 'amount'].map((value) => ({ value, label: t(`vat.form.types.${value}`) }))}
                    description={
                        type === 'percentage' && Number(amount) > 0
                            ? t('vat.form.inside', { vat: formatMoney(vatShare(amount, data[field('vat_percentage')]), currency), amount: formatMoney(Number(amount), currency) })
                            : t('vat.form.hint')
                    }
                />
                {type === 'percentage' && <PercentageField {...bind('vat_percentage')} />}
                {type === 'amount' && <MoneyField {...bind('vat_amount')} label={t('vat.form.amount')} currency={currency} className="sm:max-w-64" />}
            </div>
        </div>
    );
}

/**
 * The optional VAT on an agreement, for each of its `years`: how much, and
 * the day it was received, or paid when `direction` is `out`, left empty
 * until then. `types` are the choices offered; `children` follow them, such
 * as the rate of VAT charged on top of the rent.
 */
export function YearlyVatFields({ data, setData, errors, years, currency, direction = 'in', types = ['none', 'percentage', 'amount'], children }) {
    const { t, formatMoney } = useTranslation();
    const { period } = useLeasingFormat();
    const type = vatTypeOf(data, years);
    const rows = vatYearRows(data, years);

    const patchYear = (index, patch) =>
        setData((current) => ({
            ...current,
            vat_years: years.map((_, position) => ({ ...(current.vat_years[position] ?? {}), ...(position === index ? patch : {}) })),
        }));

    return (
        <div className="flex flex-col gap-5">
            <ChoiceField
                id="vat_type"
                label={t('vat.form.label')}
                value={type}
                onChange={(value) => setData('vat_type', value)}
                options={types.map((value) => ({ value, label: t(`vat.form.types.${value}`) }))}
                description={t(`vat.form.typeHints.${type}.${direction}`)}
                error={errors.vat_type}
            />
            {type === 'percentage' && (
                <PercentageField id="vat_percentage" value={data.vat_percentage} onChange={(value) => setData('vat_percentage', value)} error={errors.vat_percentage} />
            )}
            {children}

            {type !== 'none' && rows.length === 0 && <p className="text-sm text-muted-foreground">{t('vat.form.noYears')}</p>}
            {type !== 'none' && rows.length > 0 && (
                <ol className="flex flex-col divide-y rounded-xl border">
                    {rows.map((row, index) => (
                        <li key={row.start} className="grid items-start gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_11rem_11rem]">
                            <div className="flex flex-col gap-0.5 sm:pt-1">
                                <span className="text-sm font-semibold">{t('vat.year', { year: index + 1 })}</span>
                                <span className="text-[0.8125rem] text-muted-foreground">{period(row.start, row.end)}</span>
                                <span className="text-[0.8125rem] text-muted-foreground tabular-nums">{t('vat.form.rent', { amount: formatMoney(row.base, currency) })}</span>
                            </div>
                            {type === 'amount' ? (
                                <MoneyField
                                    id={`vat_years_${index}_amount`}
                                    label={t('vat.form.amount')}
                                    value={row.amount}
                                    onChange={(amount) => patchYear(index, { amount })}
                                    currency={currency}
                                    error={errors[`vat_years.${index}.amount`]}
                                />
                            ) : (
                                <div className="flex flex-col gap-2">
                                    <span className="text-sm font-medium">{t('vat.form.amount')}</span>
                                    <span className="flex min-h-9 items-center font-semibold tabular-nums">{formatMoney(row.amount, currency)}</span>
                                </div>
                            )}
                            <TextField
                                id={`vat_years_${index}_settled_on`}
                                type="date"
                                max={todayIso()}
                                label={t(`vat.settledOn.${direction}`)}
                                value={row.settledOn}
                                onChange={(settledOn) => patchYear(index, { settled_on: settledOn })}
                                error={errors[`vat_years.${index}.settled_on`]}
                                description={row.settledOn ? undefined : t(`vat.notYet.${direction}`)}
                            />
                        </li>
                    ))}
                </ol>
            )}
        </div>
    );
}

/**
 * The form section an agreement's VAT sits in.
 */
export function VatSection({ direction = 'in', children }) {
    const { t } = useTranslation();

    return (
        <FormSection title={t('vat.title')} icon={PercentIcon} description={t(`vat.form.description.${direction}`)}>
            {children}
        </FormSection>
    );
}
