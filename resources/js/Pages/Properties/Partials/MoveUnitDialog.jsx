import ActionDialog from '@/Components/ActionDialog';
import { ChoiceField, TextField } from '@/Components/FormFields';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { FieldGroup } from '@/components/ui/field';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { useForm } from '@inertiajs/react';
import { ArrowLeftRightIcon, ArrowRightIcon, CircleAlertIcon, InfoIcon } from 'lucide-react';
import { useEffect } from 'react';

const MODE_ICONS = { move: ArrowRightIcon, swap: ArrowLeftRightIcon };

const SUGGESTIONS = 12;

/**
 * The holding of a row that can change unit: the latest contract or
 * short-term rental that has not ended. Null when there is none.
 */
export function movableHolding(row) {
    return row.holdings.find((holding) => holding.isLatest && holding.isMovable) ?? null;
}

/**
 * Whether a row is empty and can take someone moving in.
 */
export const isFree = (row) => row.allocation === 'empty' && row.inService;

const findRow = (rows, number) => {
    const needle = number.trim().toLowerCase();

    return needle === '' ? null : (rows.find((row) => row.number.toLowerCase() === needle) ?? null);
};

/**
 * Change a contract's client or a short-term renter to another unit of the
 * same kind, by its number: move into an empty one, or swap with whoever
 * holds the other. Empty units (for a move) or held ones (for a swap) are
 * offered as quick picks; the server checks the unit really is free, or
 * that the swap clashes with nobody else.
 */
export default function MoveUnitDialog({ kind, rows, propertyId, move, onClose }) {
    const { t } = useTranslation();
    const form = useForm({ kind, unit_id: '', holder: '', holder_id: '', target: '', mode: 'move' });
    const { data, setData, errors, processing } = form;

    useEffect(() => {
        if (move) {
            form.clearErrors();
            form.setData({
                kind,
                unit_id: move.row.id,
                holder: move.holding.reference.kind,
                holder_id: move.holding.reference.id,
                target: move.target ?? '',
                mode: move.mode ?? 'move',
            });
        }
    }, [move]);

    if (!move) {
        return null;
    }

    const { row, holding } = move;
    const unitName = t(`propertyAllocation.move.unit.${kind}`);
    const unitNameCapitalised = unitName.charAt(0).toUpperCase() + unitName.slice(1);
    const chosen = findRow(rows, data.target);
    const chosenHolder = chosen ? movableHolding(chosen) : null;
    const suggestions = rows
        .filter((other) => other.id !== row.id && (data.mode === 'swap' ? movableHolding(other) !== null : isFree(other)))
        .slice(0, SUGGESTIONS);

    const choose = (number) => {
        form.clearErrors('target');
        setData('target', number);
    };

    let hint = null;

    if (chosen && chosen.id !== row.id) {
        if (data.mode === 'move' && !isFree(chosen)) {
            hint = { tone: 'warning', text: t('propertyAllocation.move.hint.occupied', { unit: unitNameCapitalised, number: chosen.number }) };
        } else if (data.mode === 'swap' && chosenHolder) {
            hint = {
                tone: 'info',
                text: t('propertyAllocation.move.hint.swap', {
                    name: holding.client.name,
                    other: chosenHolder.client.name,
                    unit: unitName,
                    from: row.number,
                    to: chosen.number,
                }),
            };
        } else if (data.mode === 'swap' && isFree(chosen)) {
            hint = { tone: 'info', text: t('propertyAllocation.move.hint.emptySwap', { unit: unitNameCapitalised, number: chosen.number }) };
        }
    }

    return (
        <ActionDialog
            open={Boolean(move)}
            onOpenChange={(open) => !open && onClose()}
            title={t('propertyAllocation.move.title', { name: holding.client.name, unit: unitName })}
            description={t('propertyAllocation.move.description', { unit: unitName, number: row.number, reference: holding.reference.number })}
            submitLabel={t(`propertyAllocation.move.submit.${data.mode}`)}
            processing={processing}
            className="sm:max-w-lg"
            onSubmit={() => form.post(route('properties.allocation.move', propertyId), { preserveScroll: true, onSuccess: onClose })}
        >
            <FieldGroup className="gap-4">
                <ChoiceField
                    id="allocation-move-mode"
                    label={t('propertyAllocation.move.mode')}
                    value={data.mode}
                    onChange={(mode) => {
                        form.clearErrors('target');
                        setData('mode', mode);
                    }}
                    options={['move', 'swap'].map((mode) => ({
                        value: mode,
                        label: t(`propertyAllocation.move.modes.${mode}`, { unit: unitName }),
                        icon: MODE_ICONS[mode],
                    }))}
                    error={errors.mode}
                />
                <TextField
                    id="allocation-move-target"
                    label={t(`propertyAllocation.move.target.${data.mode}`, { unit: unitName })}
                    value={data.target}
                    onChange={choose}
                    error={errors.target}
                    placeholder={t('propertyAllocation.move.placeholder')}
                    autoComplete="off"
                    autoFocus
                    dir="auto"
                    inputClassName="font-semibold"
                />
                {suggestions.length > 0 && (
                    <div className="flex flex-col gap-2">
                        <span className="text-xs font-medium text-muted-foreground">
                            {t(`propertyAllocation.move.suggestions.${data.mode}`, { unit: unitName })}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                            {suggestions.map((other) => {
                                const otherHolder = movableHolding(other);
                                const isChosen = chosen?.id === other.id;

                                return (
                                    <button
                                        key={other.id}
                                        type="button"
                                        onClick={() => choose(other.number)}
                                        aria-pressed={isChosen}
                                        className={cn(
                                            'inline-flex h-8 max-w-56 items-center gap-1.5 rounded-md border px-2.5 text-[0.8125rem] font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                            isChosen
                                                ? 'border-primary bg-primary text-primary-foreground'
                                                : 'bg-card hover:border-brand-cyan/40 hover:bg-brand-cyan/10',
                                        )}
                                    >
                                        <span dir="auto">{other.number}</span>
                                        {otherHolder && (
                                            <span dir="auto" className={cn('truncate text-xs font-normal', isChosen ? 'opacity-80' : 'text-muted-foreground')}>
                                                {otherHolder.client.name}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
            </FieldGroup>
            {hint && (
                <Alert variant={hint.tone === 'warning' ? 'destructive' : 'default'}>
                    {hint.tone === 'warning' ? <CircleAlertIcon /> : <InfoIcon />}
                    <AlertDescription>{hint.text}</AlertDescription>
                </Alert>
            )}
        </ActionDialog>
    );
}
