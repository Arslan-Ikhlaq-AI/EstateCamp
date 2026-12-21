import ActionDialog from '@/Components/ActionDialog';
import { METHOD_ICONS } from '@/Components/FinanceBadges';
import { ChequePhotoInput } from '@/Components/ChequeScheduleFields';
import Money from '@/Components/Money';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { todayIso } from '@/hooks/use-leasing-format';
import { useTranslation } from '@/hooks/use-translation';

/**
 * Ways of paying into the company's bank: they need a photo of the
 * transfer or receipt, and an admin approves them once the money is found
 * in the account.
 */
const BANK_METHODS = ['bank_transfer', 'card'];

/**
 * The details of a payment typed into a rent row, asked for once its tick
 * is pressed: for cash or a transfer, the day it was paid, a reference
 * and a photo of the receipt or transfer (required for a transfer); for a
 * cheque, its number, bank, date and both photos, as collecting a cheque
 * needs everywhere. A transfer is saved as transferred, waiting for an
 * admin to approve it. `form` is the row's Inertia form, which holds the
 * amount and method and these details together.
 */
export default function RecordPaymentDialog({ open, onOpenChange, form, account, currency, banks, onSubmit }) {
    const { t, formatCurrency } = useTranslation();
    const words = (key, values) => t(`propertyPayments.record.${key}`, values);
    const { method } = form.data;
    const isCheque = method === 'cheque';
    const isBank = BANK_METHODS.includes(method);
    const MethodIcon = METHOD_ICONS[method];
    const idFor = (name) => `record-${account.key}-${name}`;
    const field = (name, label, input, { description, required = false } = {}) => (
        <Field data-invalid={form.errors[name] ? true : undefined}>
            <FieldLabel htmlFor={idFor(name)}>
                {label}
                {!required && <span className="font-normal text-muted-foreground">({words('optional')})</span>}
            </FieldLabel>
            {input}
            {description && <FieldDescription>{description}</FieldDescription>}
            <FieldError>{form.errors[name]}</FieldError>
        </Field>
    );
    const photo = (name, label, required) => (
        <ChequePhotoInput
            id={idFor(name)}
            label={label}
            required={required}
            file={form.data[name]}
            onFile={(file) => form.setData(name, file)}
            onRemove={() => form.setData(name, null)}
            error={form.errors[name]}
        />
    );

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={words('title', { name: account.client.name })}
            description={words(isCheque ? 'chequeDescription' : isBank ? 'bankDescription' : 'cashDescription')}
            submitLabel={words('submit', { amount: formatCurrency(Number(form.data.amount) || 0, currency) })}
            onSubmit={onSubmit}
            processing={form.processing}
            className="sm:max-w-lg"
        >
            <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/60 px-4 py-3 ring-1 ring-foreground/[0.06] ring-inset">
                <div className="flex min-w-0 flex-col">
                    <span className="text-xs text-muted-foreground">
                        {account.number} · {words('amount')}
                    </span>
                    <span className="font-heading text-xl font-bold tracking-tight tabular-nums">
                        <Money value={Number(form.data.amount) || 0} currency={currency} whole />
                    </span>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-card px-3 py-1 text-[0.8125rem] font-medium ring-1 ring-foreground/10">
                    {MethodIcon && <MethodIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />}
                    {t(`leasing.methods.${method}`)}
                </span>
            </div>
            {form.errors.amount && <p className="text-sm text-destructive">{form.errors.amount}</p>}

            {isCheque ? (
                <div className="grid gap-4 sm:grid-cols-2">
                    {field(
                        'cheque_number',
                        words('chequeNumber'),
                        <Input
                            id={idFor('cheque_number')}
                            value={form.data.cheque_number}
                            onChange={(event) => form.setData('cheque_number', event.target.value)}
                            className="font-mono"
                            aria-invalid={form.errors.cheque_number ? true : undefined}
                        />,
                        { required: true },
                    )}
                    {field(
                        'cheque_date',
                        words('chequeDate'),
                        <Input
                            id={idFor('cheque_date')}
                            type="date"
                            value={form.data.cheque_date}
                            onChange={(event) => form.setData('cheque_date', event.target.value)}
                            aria-invalid={form.errors.cheque_date ? true : undefined}
                        />,
                        { required: true },
                    )}
                    <div className="sm:col-span-2">
                        {field(
                            'bank_name',
                            words('bank'),
                            <>
                                <Input
                                    id={idFor('bank_name')}
                                    value={form.data.bank_name}
                                    onChange={(event) => form.setData('bank_name', event.target.value)}
                                    list={idFor('banks')}
                                    aria-invalid={form.errors.bank_name ? true : undefined}
                                />
                                <datalist id={idFor('banks')}>
                                    {banks.map((bank) => (
                                        <option key={bank} value={bank} />
                                    ))}
                                </datalist>
                            </>,
                            { required: true },
                        )}
                    </div>
                    {photo('front_image', words('front'), true)}
                    {photo('back_image', words('back'), true)}
                </div>
            ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                    {field(
                        'paid_on',
                        words('paidOn'),
                        <Input
                            id={idFor('paid_on')}
                            type="date"
                            max={todayIso()}
                            value={form.data.paid_on}
                            onChange={(event) => form.setData('paid_on', event.target.value)}
                            aria-invalid={form.errors.paid_on ? true : undefined}
                        />,
                        { required: true },
                    )}
                    {field(
                        'reference',
                        words(isBank ? 'transferReference' : 'receiptNumber'),
                        <Input
                            id={idFor('reference')}
                            value={form.data.reference}
                            onChange={(event) => form.setData('reference', event.target.value)}
                            maxLength={100}
                            aria-invalid={form.errors.reference ? true : undefined}
                        />,
                    )}
                    <div className="sm:col-span-2">{photo('proof_image', words(isBank ? 'transferPhoto' : 'receiptPhoto'), isBank)}</div>
                </div>
            )}

            {field(
                'notes',
                words('notes'),
                <Textarea
                    id={idFor('notes')}
                    value={form.data.notes}
                    onChange={(event) => form.setData('notes', event.target.value)}
                    rows={2}
                    maxLength={2000}
                />,
            )}
        </ActionDialog>
    );
}
