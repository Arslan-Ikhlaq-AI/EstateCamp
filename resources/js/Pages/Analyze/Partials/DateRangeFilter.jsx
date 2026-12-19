import { TextField } from '@/Components/FormFields';
import { PERIOD_PRESETS, usePeriodLabel } from '@/Components/PeriodFilter';
import { Button } from '@/components/ui/button';
import { FieldGroup } from '@/components/ui/field';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { CalendarDaysIcon, ChevronDownIcon } from 'lucide-react';
import { useId, useState } from 'react';

/**
 * The first and last day to type or pick, and the named periods that fill
 * them in one press. It opens on the dates shown.
 */
function RangeForm({ period, onApply }) {
    const { t } = useTranslation();
    const id = useId();
    const [from, setFrom] = useState(period.from);
    const [to, setTo] = useState(period.to);
    const isBackwards = Boolean(from && to && to < from);
    const current = period.value || period.default;

    return (
        <div className="flex flex-col gap-4">
            <form
                onSubmit={(event) => {
                    event.preventDefault();

                    if (from && to && !isBackwards) {
                        onApply(`${from}..${to}`);
                    }
                }}
            >
                <FieldGroup className="gap-3">
                    <div className="grid grid-cols-2 gap-3">
                        <TextField id={`${id}-from`} type="date" label={t('finance.period.from')} value={from} onChange={setFrom} inputClassName="tabular-nums" />
                        <TextField
                            id={`${id}-to`}
                            type="date"
                            label={t('finance.period.to')}
                            value={to}
                            min={from}
                            onChange={setTo}
                            inputClassName="tabular-nums"
                            error={isBackwards ? t('finance.period.invalidRange') : undefined}
                        />
                    </div>
                    <Button type="submit" disabled={!from || !to || isBackwards}>
                        {t('analyze.filters.show')}
                    </Button>
                </FieldGroup>
            </form>
            <div className="grid grid-cols-2 gap-1.5 border-t pt-3.5">
                {PERIOD_PRESETS.map((preset) => (
                    <Button
                        key={preset}
                        variant="ghost"
                        size="sm"
                        aria-pressed={preset === current}
                        onClick={() => onApply(preset)}
                        className="justify-start rounded-lg font-medium aria-pressed:bg-brand-royal aria-pressed:text-white dark:aria-pressed:bg-brand-blue"
                    >
                        {t(`finance.period.${preset}`)}
                    </Button>
                ))}
            </div>
        </div>
    );
}

/**
 * The dates the page or one chart covers: a button with the dates, opening
 * on From and To. `onChange` gets the period as the URL carries it. `small`
 * is the size of a chart's own, `isOwn` marks one that differs from the page's.
 */
export default function DateRangeFilter({ period, onChange, small = false, isOwn = false }) {
    const { t } = useTranslation();
    const { range } = usePeriodLabel();
    const [isOpen, setIsOpen] = useState(false);

    return (
        <Popover open={isOpen} onOpenChange={setIsOpen}>
            <PopoverTrigger
                aria-label={`${t('finance.period.label')}: ${range(period)}`}
                render={
                    <Button
                        variant="outline"
                        size={small ? 'sm' : 'default'}
                        className={cn(
                            'rounded-xl text-heading dark:text-foreground',
                            small ? 'rounded-lg text-[0.8125rem]' : 'px-3 text-[0.875rem] shadow-[0_1px_2px_rgb(11_26_92/0.05)]',
                            isOwn && 'border-brand-blue/30 bg-blue-50 text-brand-royal dark:bg-brand-cyan/10 dark:text-brand-cyan',
                        )}
                    />
                }
            >
                <CalendarDaysIcon data-icon="inline-start" className="text-brand-royal dark:text-brand-cyan" />
                <span className="tabular-nums">{range(period)}</span>
                <ChevronDownIcon data-icon="inline-end" className="text-muted-foreground" />
            </PopoverTrigger>
            <PopoverContent className="w-84">
                <RangeForm
                    period={period}
                    onApply={(value) => {
                        setIsOpen(false);
                        onChange(value);
                    }}
                />
            </PopoverContent>
        </Popover>
    );
}
