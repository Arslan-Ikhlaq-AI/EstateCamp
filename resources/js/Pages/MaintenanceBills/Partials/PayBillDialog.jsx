import ActionDialog from '@/Components/ActionDialog';
import { METHOD_ICONS } from '@/Components/FinanceBadges';
import { ChoiceField, MoneyField, TextField } from '@/Components/FormFields';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { FieldGroup } from '@/components/ui/field';
import { todayIso } from '@/hooks/use-leasing-format';
import { useTranslation } from '@/hooks/use-translation';
import { InvoiceInput } from '@/Pages/Maintenance/Partials/CostFields';
import PaymentProofFields, { noProofPhotos } from '@/Pages/Maintenance/Partials/PaymentProofFields';
import { useForm } from '@inertiajs/react';
import { CircleAlertIcon } from 'lucide-react';

/**
 * A maintenance job, as the maintenance pages list it, in the shape
 * PayBillDialog takes.
 */
export const billFromJob = (job) => ({
    id: job.id,
    number: job.number,
    amount: job.amount,
    vendor: job.vendor,
    paymentMethod: job.payment_method,
    invoiceNumber: job.invoice_number,
    invoiceUrl: job.invoiceUrl,
    invoiceName: job.invoice_name,
});

/**
 * Pay a maintenance bill with proof: the amount, the day, how it was paid
 * and a reference, the vendor's invoice (unless one is on file) and a photo
 * of the receipt the vendor signed, the transfer screenshot, the card slip
 * or both sides of the cheque. A payment voucher is issued.
 */
export default function PayBillDialog({ bill, currency, paymentMethods, open, onOpenChange }) {
    const { t, formatMoney } = useTranslation();
    const form = useForm({
        amount: bill.amount ?? '',
        paid_on: todayIso(),
        payment_method: paymentMethods.includes(bill.paymentMethod) ? bill.paymentMethod : paymentMethods[0],
        reference: '',
        invoice_number: bill.invoiceNumber ?? '',
        invoice: null,
        ...noProofPhotos(),
    });
    const { data, setData, errors, processing } = form;
    const bind = (field) => ({ id: `bill-${field}`, value: data[field], onChange: (value) => setData(field, value), error: errors[field] });
    const method = data.payment_method;

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('finance.bills.pay.title', { number: bill.number })}
            description={
                bill.amount === null
                    ? t('finance.bills.pay.descriptionNoCost', { vendor: bill.vendor ?? t('finance.bills.noVendor') })
                    : t('finance.bills.pay.description', { amount: formatMoney(bill.amount, currency), vendor: bill.vendor ?? t('finance.bills.noVendor') })
            }
            submitLabel={t('finance.bills.pay.submit')}
            processing={processing}
            className="max-h-[92dvh] overflow-y-auto sm:max-w-xl"
            onSubmit={() => form.post(route('maintenance-bills.pay', bill.id), { forceFormData: true, preserveScroll: true, onSuccess: () => onOpenChange(false) })}
        >
            {errors.bill && (
                <Alert variant="destructive">
                    <CircleAlertIcon />
                    <AlertDescription>{errors.bill}</AlertDescription>
                </Alert>
            )}
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <MoneyField {...bind('amount')} label={t('finance.bills.pay.amount')} currency={currency} />
                <TextField {...bind('paid_on')} type="date" label={t('finance.bills.pay.paidOn')} max={todayIso()} />
                <ChoiceField
                    {...bind('payment_method')}
                    // A photo belongs to the way it was paid: a receipt is not a transfer or a cheque.
                    onChange={(value) => setData((current) => ({ ...current, payment_method: value, ...noProofPhotos() }))}
                    label={t('finance.bills.pay.method')}
                    options={paymentMethods.map((value) => ({ value, label: t(`leasing.methods.${value}`), icon: METHOD_ICONS[value] }))}
                    className="sm:col-span-2"
                />
                <TextField {...bind('invoice_number')} label={t('maintenance.form.fields.invoiceNumber')} optional />
                {method !== 'cash' && (
                    <TextField
                        {...bind('reference')}
                        label={t(method === 'cheque' ? 'finance.bills.pay.chequeNumber' : 'finance.bills.pay.reference')}
                        placeholder={method === 'cheque' ? undefined : t('finance.bills.pay.referencePlaceholder')}
                        optional
                        inputClassName="font-mono"
                    />
                )}
                <InvoiceInput
                    id="bill-invoice"
                    label={t('maintenance.form.fields.invoice')}
                    required={!bill.invoiceUrl}
                    file={data.invoice}
                    url={bill.invoiceUrl}
                    name={bill.invoiceName}
                    removed={false}
                    removable={false}
                    onFile={(file) => setData('invoice', file)}
                    onRemove={() => setData('invoice', null)}
                    error={errors.invoice}
                    className="sm:col-span-2"
                />
                <PaymentProofFields idPrefix="bill" method={method} data={data} setData={setData} errors={errors} className="sm:col-span-2" />
            </FieldGroup>
        </ActionDialog>
    );
}
