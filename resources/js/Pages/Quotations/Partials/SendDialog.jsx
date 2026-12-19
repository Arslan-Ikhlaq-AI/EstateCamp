import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FieldError } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { CircleAlertIcon, MailIcon, MessageCircleIcon, SendIcon, TriangleAlertIcon } from 'lucide-react';
import { useState } from 'react';

/**
 * One way of sending, as a box to tick with the number or address it goes
 * to. Ticking it puts the cursor in its field.
 */
function Channel({ id, icon: Icon, tone, title, hint, checked, onCheckedChange, error, children }) {
    return (
        <div className={cn('flex flex-col gap-2.5 rounded-xl p-3.5 ring-1 transition-colors', checked ? 'bg-blue-50/60 ring-brand-blue/40 dark:bg-muted/40' : 'ring-slate-200 dark:ring-border')}>
            <label htmlFor={id} className="flex cursor-pointer items-center gap-3">
                <Checkbox id={id} checked={checked} onCheckedChange={onCheckedChange} className="size-5" />
                <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg text-white', tone)}>
                    <Icon className="size-5" />
                </span>
                <span className="flex min-w-0 flex-col">
                    <span className="font-semibold text-heading">{title}</span>
                    <span className="text-xs text-muted-foreground">{hint}</span>
                </span>
            </label>
            {checked && children}
            <FieldError>{error}</FieldError>
        </div>
    );
}

/**
 * The last step before a quotation goes out: tick WhatsApp, email or both,
 * check the number and the address. A company that connected its own
 * WhatsApp number (`whatsappNumber`) has the PDF sent into the chat by
 * itself, with its approved template's words; the others write the words
 * WhatsApp opens with, before the PDF's link. An email carries no words:
 * it is the quotation itself.
 * `recipient` is `{ name, phone, email }` and `onRecipientChange(detail,
 * value)` changes it on the page too. `emptyBlanks` names the blanks still
 * left empty; `errors` are the server's, by field; `problem` is anything
 * else that stopped the sending.
 */
export default function SendDialog({ open, onOpenChange, number, recipient, onRecipientChange, whatsappNumber, defaultMessage, emptyBlanks, errors, problem, processing, onSend }) {
    const { t } = useTranslation();
    const can = useCan();
    const [byWhatsapp, setByWhatsapp] = useState(Boolean(recipient.phone));
    const [byEmail, setByEmail] = useState(Boolean(recipient.email));
    const [message, setMessage] = useState(defaultMessage);
    const otherErrors = ['name', 'recipient_name', 'by_email', 'pdf', 'content_html'].map((key) => errors[key]).filter(Boolean);

    return (
        <Dialog open={open} onOpenChange={(next) => !processing && onOpenChange(next)}>
            <DialogContent className="sm:max-w-lg">
                <form
                    noValidate
                    className="flex flex-col gap-4"
                    onSubmit={(event) => {
                        event.preventDefault();
                        onSend({ byWhatsapp, byEmail, message: byWhatsapp ? message : '' });
                    }}
                >
                    <DialogHeader>
                        <DialogTitle>{t('quotations.send.title', { number })}</DialogTitle>
                        <DialogDescription>{t('quotations.send.description')}</DialogDescription>
                    </DialogHeader>

                    {recipient.name && (
                        <p className="flex items-baseline gap-2 text-sm">
                            <span className="text-muted-foreground">{t('quotations.send.to')}</span>
                            <span dir="auto" className="font-semibold text-heading">
                                {recipient.name}
                            </span>
                        </p>
                    )}

                    <Channel
                        id="send-whatsapp"
                        icon={MessageCircleIcon}
                        tone="bg-emerald-600"
                        title={t('quotations.send.whatsapp')}
                        hint={whatsappNumber ? t('quotations.send.whatsappDirect', { number: whatsappNumber }) : t('quotations.send.whatsappHint')}
                        checked={byWhatsapp}
                        onCheckedChange={setByWhatsapp}
                        error={errors.recipient_phone}
                    >
                        <Input
                            type="tel"
                            dir="ltr"
                            aria-label={t('quotations.fields.phone')}
                            placeholder="+971 50 123 4567"
                            value={recipient.phone}
                            onChange={(event) => onRecipientChange('phone', event.target.value)}
                            aria-invalid={Boolean(errors.recipient_phone)}
                            autoFocus={!recipient.phone}
                        />
                    </Channel>

                    <Channel
                        id="send-email"
                        icon={MailIcon}
                        tone="bg-brand-royal"
                        title={t('quotations.send.email')}
                        hint={t('quotations.send.emailHint')}
                        checked={byEmail}
                        onCheckedChange={setByEmail}
                        error={errors.recipient_email}
                    >
                        <Input
                            type="email"
                            dir="ltr"
                            aria-label={t('quotations.fields.email')}
                            placeholder="name@company.com"
                            value={recipient.email}
                            onChange={(event) => onRecipientChange('email', event.target.value)}
                            aria-invalid={Boolean(errors.recipient_email)}
                            autoFocus={!recipient.email}
                        />
                    </Channel>

                    {byWhatsapp && !whatsappNumber && (
                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="send-message" className="text-sm font-semibold text-slate-800 dark:text-foreground">
                                {t('quotations.send.message')}
                            </label>
                            <Textarea id="send-message" dir="auto" rows={5} maxLength={1000} value={message} onChange={(event) => setMessage(event.target.value)} />
                            <p className="text-xs text-muted-foreground">
                                {t('quotations.send.messageHint')}{' '}
                                {can('quotations.whatsapp') && (
                                    <Link href={route('quotation-whatsapp.edit')} className="font-semibold text-brand-royal underline-offset-4 hover:underline dark:text-brand-cyan">
                                        {t('quotations.send.connectWhatsapp')}
                                    </Link>
                                )}
                            </p>
                        </div>
                    )}

                    {emptyBlanks.length > 0 && (
                        <Alert className="border-warning/30 bg-warning/[0.07] *:[svg]:text-warning">
                            <TriangleAlertIcon />
                            <AlertDescription>{t('quotations.send.emptyBlanks', { count: emptyBlanks.length, names: emptyBlanks.join(', ') })}</AlertDescription>
                        </Alert>
                    )}

                    {[problem, ...otherErrors].filter(Boolean).map((text) => (
                        <Alert key={text} variant="destructive">
                            <CircleAlertIcon />
                            <AlertDescription>{text}</AlertDescription>
                        </Alert>
                    ))}

                    <DialogFooter>
                        <DialogClose render={<Button type="button" variant="outline" disabled={processing} />}>{t('leasing.common.cancel')}</DialogClose>
                        <Button type="submit" disabled={processing || (!byWhatsapp && !byEmail)}>
                            {processing ? <Spinner data-icon="inline-start" /> : <SendIcon data-icon="inline-start" className="rtl:-scale-x-100" />}
                            {processing ? t('quotations.send.sending') : t('quotations.send.submit')}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
