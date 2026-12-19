import ActionDialog from '@/Components/ActionDialog';
import { DetailList, SectionCard } from '@/Components/DetailCards';
import { TextareaField, TextField } from '@/Components/FormFields';
import { ToneBadge } from '@/Components/LeasingBadges';
import RowActions from '@/Components/RowActions';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { router, useForm } from '@inertiajs/react';
import axios from 'axios';
import { CheckIcon, CircleCheckIcon, CircleXIcon, CopyIcon, LinkIcon, MailIcon, RotateCwIcon, SendIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const STATUSES = {
    sent: { tone: 'primary', icon: SendIcon },
    link: { tone: 'primary', icon: LinkIcon },
    continue: { tone: 'success', icon: CircleCheckIcon },
    terminate: { tone: 'danger', icon: CircleXIcon },
};

/**
 * Where the question about a contract's end stands: mail sent, link copied, or what the client answered.
 */
export function ContractNoticeBadge({ status }) {
    const { t } = useTranslation();
    const { tone, icon } = STATUSES[status];

    return (
        <ToneBadge tone={tone} icon={icon}>
            {t(`leasing.contracts.notice.status.${status}`)}
        </ToneBadge>
    );
}

/**
 * Asks where to send the email, with the client's own address filled in, and sends it.
 */
function SendDialog({ contract, onClose }) {
    const { t, formatDate } = useTranslation();
    const form = useForm({ email: contract.notice.latest?.email ?? contract.notice.email ?? '' });

    return (
        <ActionDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title={t('leasing.contracts.notice.title')}
            description={t('leasing.contracts.notice.description', { client: contract.client.name, number: contract.number, date: formatDate(contract.endDate) })}
            submitLabel={t('leasing.contracts.notice.send')}
            processing={form.processing}
            onSubmit={() => form.post(route('contracts.notices.store', contract.id), { preserveScroll: true, onSuccess: onClose })}
        >
            <TextField
                id={`notice-email-${contract.id}`}
                type="email"
                label={t('leasing.contracts.notice.email')}
                value={form.data.email}
                onChange={(value) => form.setData('email', value)}
                error={form.errors.email}
                description={contract.notice.email ? undefined : t('leasing.contracts.notice.emailSaved')}
                placeholder="name@example.com"
                autoComplete="off"
                autoFocus
            />
        </ActionDialog>
    );
}

/**
 * What staff can do while the client has not answered, as items for the
 * menu of a row: copy the link the client answers on, or write down the
 * answer of a client who told them. None once there is an answer, or when
 * the contract does not finish within 100 days. `onPick` gets the action,
 * to open NoticeActionDialog with.
 */
export function noticeActions(contract, t, onPick) {
    const { canSend, latest } = contract.notice;

    if (!canSend || latest?.answeredAt) {
        return [];
    }

    return [
        { label: t('leasing.contracts.notice.link.copy'), icon: LinkIcon, onClick: () => onPick('link'), permission: 'contracts.edit' },
        { label: t('leasing.contracts.notice.record.continue'), icon: CircleCheckIcon, onClick: () => onPick('continue'), permission: 'contracts.edit' },
        { label: t('leasing.contracts.notice.record.terminate'), icon: CircleXIcon, onClick: () => onPick('terminate'), permission: 'contracts.edit' },
    ];
}

/**
 * The dialog of an action picked from noticeActions().
 */
export function NoticeActionDialog({ contract, action, onClose }) {
    return action === 'link' ? <LinkDialog contract={contract} onClose={onClose} /> : <RecordDialog contract={contract} answer={action} onClose={onClose} />;
}

/**
 * Confirms what the client told staff they want, with an optional note.
 */
function RecordDialog({ contract, answer, onClose }) {
    const { t, formatDate } = useTranslation();
    const form = useForm({ answer, note: '' });

    return (
        <ActionDialog
            open
            onOpenChange={(open) => !open && onClose()}
            title={t(`leasing.contracts.notice.record.${answer}`)}
            description={t(`leasing.contracts.notice.record.description.${answer}`, { client: contract.client.name, number: contract.number, date: formatDate(contract.endDate) })}
            submitLabel={t(`leasing.contracts.notice.record.submit.${answer}`)}
            destructive={answer === 'terminate'}
            processing={form.processing}
            onSubmit={() => form.post(route('contracts.notices.answer', contract.id), { preserveScroll: true, onSuccess: onClose })}
        >
            <TextareaField
                id={`notice-note-${contract.id}`}
                label={t('leasing.contracts.notice.record.note')}
                value={form.data.note}
                onChange={(value) => form.setData('note', value)}
                error={form.errors.answer ?? form.errors.email ?? form.errors.note}
                maxLength={1000}
                dir="auto"
                optional
            />
        </ActionDialog>
    );
}

/**
 * The link the client answers on, to paste into WhatsApp. It is copied as
 * soon as it opens; where the browser does not allow that, it is there to
 * be copied by hand.
 */
function LinkDialog({ contract, onClose }) {
    const { t } = useTranslation();
    const [url, setUrl] = useState('');
    const [hasFailed, setHasFailed] = useState(false);
    const [isCopied, setIsCopied] = useState(false);
    const field = useRef(null);

    const copy = async (link) => {
        try {
            await navigator.clipboard.writeText(link);
            setIsCopied(true);
        } catch {
            setIsCopied(false);
            field.current?.select();
        }
    };

    useEffect(() => {
        let isOpen = true;

        axios
            .post(route('contracts.notices.link', contract.id))
            .then(({ data }) => {
                if (isOpen) {
                    setUrl(data.url);
                    copy(data.url);
                }
            })
            .catch(() => isOpen && setHasFailed(true));

        return () => {
            isOpen = false;
        };
    }, [contract.id]);

    const close = () => {
        onClose();

        // The first copy is kept on the contract, so its row says so.
        if (url && !contract.notice.latest) {
            router.reload({ preserveScroll: true });
        }
    };

    return (
        <Dialog open onOpenChange={(open) => !open && close()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>{t('leasing.contracts.notice.link.title')}</DialogTitle>
                    <DialogDescription>{t('leasing.contracts.notice.link.description', { client: contract.client.name, number: contract.number })}</DialogDescription>
                </DialogHeader>
                {hasFailed ? (
                    <p role="alert" className="text-sm font-medium text-destructive">
                        {t('leasing.contracts.notice.link.failed')}
                    </p>
                ) : (
                    <Input ref={field} readOnly dir="ltr" value={url} onFocus={(event) => event.target.select()} aria-label={t('leasing.contracts.notice.link.field')} />
                )}
                <DialogFooter>
                    <DialogClose render={<Button type="button" variant="outline" />}>{t('leasing.contracts.notice.link.done')}</DialogClose>
                    {!hasFailed && (
                        <Button type="button" disabled={!url} onClick={() => copy(url)}>
                            {!url ? <Spinner data-icon="inline-start" /> : isCopied ? <CheckIcon data-icon="inline-start" /> : <CopyIcon data-icon="inline-start" />}
                            <span aria-live="polite">{t(isCopied ? 'leasing.contracts.notice.link.copied' : 'leasing.contracts.notice.link.button')}</span>
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

/**
 * The email about a contract's end, in a row of contracts: a button to send
 * it when the contract finishes within 100 days, then where it stands, with
 * a small button to send it again while the client has not answered. Shows
 * `empty` for a contract it is not for. `withActions` adds a menu holding
 * noticeActions(), for rows without a menu of their own.
 */
export function ContractNoticeCell({ contract, empty = null, withActions = false }) {
    const { t, formatDate } = useTranslation();
    const can = useCan();
    const [isSending, setIsSending] = useState(false);
    const [action, setAction] = useState(null);
    const { canSend, latest } = contract.notice;
    const maySend = canSend && can('contracts.edit');

    if (!latest && !maySend) {
        return empty;
    }

    const items = noticeActions(contract, t, setAction);
    const menu = withActions && items.length > 0 && <RowActions label={contract.number} items={items} />;

    return (
        <>
            {latest ? (
                <div className="flex items-center gap-1.5">
                    <div className="flex flex-col items-start gap-1">
                        <ContractNoticeBadge status={latest.status} />
                        <span className="text-xs text-muted-foreground">{formatDate((latest.answeredAt ?? latest.sentAt).slice(0, 10))}</span>
                    </div>
                    {maySend && !latest.answeredAt && (
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setIsSending(true)}
                            aria-label={t(latest.email ? 'leasing.contracts.notice.againFor' : 'leasing.contracts.notice.sendFor', { number: contract.number })}
                            title={t(latest.email ? 'leasing.contracts.notice.again' : 'leasing.contracts.notice.send')}
                        >
                            {latest.email ? <RotateCwIcon /> : <MailIcon />}
                        </Button>
                    )}
                    {menu}
                </div>
            ) : (
                <div className="flex items-center gap-1.5">
                    <Button variant="soft" size="sm" onClick={() => setIsSending(true)} aria-label={t('leasing.contracts.notice.sendFor', { number: contract.number })}>
                        <MailIcon data-icon="inline-start" />
                        {t('leasing.contracts.notice.send')}
                    </Button>
                    {menu}
                </div>
            )}
            {isSending && <SendDialog contract={contract} onClose={() => setIsSending(false)} />}
            {action && <NoticeActionDialog contract={contract} action={action} onClose={() => setAction(null)} />}
        </>
    );
}

/**
 * The same on the contract's own page, as a card: to whom and when the
 * email went or its link was copied, and the client's answer with their message. Hidden for a
 * contract it is not for.
 */
export function ContractNoticeCard({ contract }) {
    const { t, formatDate } = useTranslation();
    const can = useCan();
    const [isSending, setIsSending] = useState(false);
    const [action, setAction] = useState(null);
    const { canSend, latest } = contract.notice;
    const maySend = canSend && can('contracts.edit');

    if (!latest && !maySend) {
        return null;
    }

    return (
        <SectionCard title={t('leasing.contracts.notice.card')} action={latest && <ContractNoticeBadge status={latest.status} />}>
            <div className="flex flex-col gap-4">
                <p className="text-sm text-pretty text-muted-foreground">{t(`leasing.contracts.notice.next.${latest?.status ?? 'none'}`)}</p>
                {latest && (
                    <DetailList
                        columns={1}
                        rows={[
                            ...(latest.email ? [{ label: t('leasing.contracts.notice.sentTo'), value: latest.email }] : []),
                            { label: t(latest.email ? 'leasing.contracts.notice.sentOn' : 'leasing.contracts.notice.link.copiedOn'), value: [formatDate(latest.sentAt.slice(0, 10)), latest.sentBy].filter(Boolean).join(' · ') },
                            ...(latest.answeredAt ? [{ label: t('leasing.contracts.notice.answeredOn'), value: [formatDate(latest.answeredAt.slice(0, 10)), latest.recordedBy && t('leasing.contracts.notice.record.by', { name: latest.recordedBy })].filter(Boolean).join(' · ') }] : []),
                            ...(latest.note
                                ? [
                                      {
                                          label: t('leasing.contracts.notice.note'),
                                          value: (
                                              <span dir="auto" className="whitespace-pre-line">
                                                  {latest.note}
                                              </span>
                                          ),
                                      },
                                  ]
                                : []),
                        ]}
                    />
                )}
                {maySend && (
                    <div className="flex flex-wrap gap-2">
                        <Button variant={latest ? 'outline' : 'default'} onClick={() => setIsSending(true)}>
                            <MailIcon data-icon="inline-start" />
                            {t(latest?.email ? 'leasing.contracts.notice.again' : 'leasing.contracts.notice.send')}
                        </Button>
                        {noticeActions(contract, t, setAction).map(({ label, icon: Icon, onClick }) => (
                            <Button key={label} variant="outline" onClick={onClick}>
                                <Icon data-icon="inline-start" />
                                {label}
                            </Button>
                        ))}
                    </div>
                )}
            </div>
            {isSending && <SendDialog contract={contract} onClose={() => setIsSending(false)} />}
            {action && <NoticeActionDialog contract={contract} action={action} onClose={() => setAction(null)} />}
        </SectionCard>
    );
}
