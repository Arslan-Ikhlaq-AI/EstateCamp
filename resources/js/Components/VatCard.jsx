import ActionDialog from '@/Components/ActionDialog';
import { SectionCard } from '@/Components/DetailCards';
import { TextField } from '@/Components/FormFields';
import { Button } from '@/components/ui/button';
import { useCan } from '@/hooks/use-can';
import { todayIso, useLeasingFormat } from '@/hooks/use-leasing-format';
import { useTranslation } from '@/hooks/use-translation';
import { useForm } from '@inertiajs/react';
import { useState } from 'react';

/**
 * Says when a year's VAT was received, or paid to the landlord, for those
 * who may. Emptying the day puts it back to not received or paid yet.
 */
export function VatSettleButton({ entry, direction, description }) {
    const { t } = useTranslation();
    const can = useCan();
    const [isOpen, setIsOpen] = useState(false);
    const form = useForm({ settled_on: '' });

    if (!can('vat.edit')) {
        return null;
    }

    const open = () => {
        form.clearErrors();
        form.setData('settled_on', entry.settledOn ?? todayIso());
        setIsOpen(true);
    };

    return (
        <>
            <Button type="button" variant={entry.settledOn ? 'ghost' : 'outline'} size="sm" onClick={open}>
                {entry.settledOn ? t('vat.settle.change') : t(`vat.settle.mark.${direction}`)}
            </Button>
            <ActionDialog
                open={isOpen}
                onOpenChange={setIsOpen}
                title={t(`vat.settle.title.${direction}`)}
                description={description}
                submitLabel={t('vat.settle.save')}
                processing={form.processing}
                onSubmit={() => form.put(route('vat.update', entry.id), { preserveScroll: true, onSuccess: () => setIsOpen(false) })}
            >
                <TextField
                    id={`vat-${entry.id}-settled-on`}
                    type="date"
                    max={todayIso()}
                    label={t(`vat.settledOn.${direction}`)}
                    value={form.data.settled_on}
                    onChange={(value) => form.setData('settled_on', value)}
                    error={form.errors.settled_on}
                    description={t(`vat.settle.hint.${direction}`)}
                />
            </ActionDialog>
        </>
    );
}

/**
 * The VAT on an agreement's page, year by year: how much and the day it was
 * received or paid. Nothing without VAT.
 */
export default function VatCard({ vat, currency, direction = 'in' }) {
    const { t, formatMoney, formatDate } = useTranslation();
    const { period } = useLeasingFormat();
    const years = (vat?.years ?? []).filter((year) => year.amount > 0);

    if (years.length === 0) {
        return null;
    }

    return (
        <SectionCard title={t('vat.title')} description={vat.rate === null ? t(`vat.basis.${vat.basis}`) : t('vat.basis.percentage', { rate: vat.rate })}>
            <ul className="flex flex-col divide-y">
                {years.map((year) => (
                    <li key={year.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                        <div className="flex min-w-0 flex-col gap-0.5">
                            <span className="text-sm font-semibold tabular-nums">{formatMoney(year.amount, currency)}</span>
                            <span className="text-[0.8125rem] text-muted-foreground">{period(year.start, year.end)}</span>
                            <span className={year.settledOn ? 'text-[0.8125rem] text-success' : 'text-[0.8125rem] text-muted-foreground'}>
                                {year.settledOn ? t(`vat.done.${direction}`, { date: formatDate(year.settledOn) }) : t(`vat.notYet.${direction}`)}
                            </span>
                        </div>
                        <VatSettleButton entry={year} direction={direction} description={`${formatMoney(year.amount, currency)} · ${period(year.start, year.end)}`} />
                    </li>
                ))}
            </ul>
        </SectionCard>
    );
}
