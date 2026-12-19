import ActionDialog from '@/Components/ActionDialog';
import { DetailList, SectionCard } from '@/Components/DetailCards';
import FlashMessages from '@/Components/FlashMessages';
import PageHeader from '@/Components/PageHeader';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useCan } from '@/hooks/use-can';
import { useSentAt } from '@/hooks/use-sent-at';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, Link, router } from '@inertiajs/react';
import { CheckIcon, CircleCheckIcon, CopyPlusIcon, EyeIcon, FileTextIcon, HistoryIcon, InfoIcon, LinkIcon, MailIcon, MessageCircleIcon, PencilIcon, SendIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import DocumentFrame from './Partials/DocumentFrame';
import { QuotationStatusBadge, RecipientKindTag, SentVia } from './Partials/QuotationBadges';

/** The green button that opens WhatsApp on the customer's chat, the message and link written. */
function WhatsAppButton({ url, size = 'default', children }) {
    return (
        <Button size={size} nativeButton={false} className="bg-emerald-600 text-white shadow-emerald-700/20 hover:bg-emerald-700" render={<a href={url} target="_blank" rel="noopener noreferrer" />}>
            <MessageCircleIcon data-icon="inline-start" />
            {children}
        </Button>
    );
}

/**
 * One quotation: who it is for, the page as it went out (or as it stands,
 * for a draft), and its history: every time it was sent, to whom, how and
 * by whom, each with the PDF that went. `preview` is the version shown
 * (`sendId` null for the draft); `justSent` is the send made a moment ago,
 * for which a window confirms the email and offers to open WhatsApp.
 */
export default function Show({ quotation, sends, preview, justSent }) {
    const { t } = useTranslation();
    const can = useCan();
    const sentAt = useSentAt();
    const [isDeleteOpen, setIsDeleteOpen] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [copiedId, setCopiedId] = useState(null);
    const [confirmed, setConfirmed] = useState(() => sends.find((send) => send.id === justSent) ?? null);
    const shown = sends.find((send) => send.id === preview.sendId) ?? null;
    const canWrite = can('quotations.create');

    const showVersion = (send) => router.reload({ data: { snapshot: send.id }, only: ['preview'] });

    const copyLink = async (send) => {
        await navigator.clipboard.writeText(send.publicUrl);
        setCopiedId(send.id);
        setTimeout(() => setCopiedId(null), 2000);
    };

    const closeConfirmed = () => {
        setConfirmed(null);
        // Drop "?sent=" from the address, so reloading the page does not confirm the send again.
        router.get(route('quotations.show', quotation.id), {}, { replace: true, preserveState: true, preserveScroll: true, only: ['justSent'] });
    };

    return (
        <DashboardLayout>
            <Head title={`${quotation.number} · ${quotation.name}`} />

            <PageHeader
                breadcrumbs={[{ label: t('quotations.title'), href: route('quotations.index') }, { label: quotation.number }]}
                title={quotation.name}
                badge={<QuotationStatusBadge status={quotation.status} />}
                description={
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-semibold text-foreground tabular-nums">{quotation.number}</span>
                        {quotation.type && <span>· {quotation.type}</span>}
                        {quotation.recipientName && (
                            <span dir="auto">
                                · {t('quotations.show.for', { name: quotation.recipientName })}
                            </span>
                        )}
                    </span>
                }
                actions={
                    canWrite && (
                        <>
                            {quotation.status === 'draft' && (
                                <Button variant="outline" onClick={() => setIsDeleteOpen(true)}>
                                    <Trash2Icon data-icon="inline-start" />
                                    {t('quotations.actions.delete')}
                                </Button>
                            )}
                            <Button variant="outline" onClick={() => router.post(route('quotations.duplicate', quotation.id))}>
                                <CopyPlusIcon data-icon="inline-start" />
                                {t('quotations.actions.duplicate')}
                            </Button>
                            <Button nativeButton={false} render={<Link href={route('quotations.edit', quotation.id)} />}>
                                {quotation.status === 'draft' ? <PencilIcon data-icon="inline-start" /> : <SendIcon data-icon="inline-start" className="rtl:-scale-x-100" />}
                                {t(quotation.status === 'draft' ? 'quotations.actions.continue' : 'quotations.actions.sendAgain')}
                            </Button>
                        </>
                    )
                }
            />

            <FlashMessages errorKeys={['quotation', 'email']} />

            {quotation.hasUnsentChanges && (
                <Alert>
                    <InfoIcon />
                    <AlertDescription>{t('quotations.show.unsentChanges')}</AlertDescription>
                </Alert>
            )}

            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
                <SectionCard
                    icon={FileTextIcon}
                    title={shown ? t('quotations.show.sentVersion') : t('quotations.show.draftVersion')}
                    description={shown ? t('quotations.show.sentVersionHint', { date: sentAt(shown.sentAt), name: shown.recipientName }) : t('quotations.show.draftVersionHint')}
                    action={
                        shown && (
                            <Button variant="soft" size="sm" nativeButton={false} render={<a href={shown.pdfUrl} target="_blank" rel="noopener noreferrer" />}>
                                <FileTextIcon data-icon="inline-start" />
                                {t('quotations.actions.pdf')}
                            </Button>
                        )
                    }
                    flush
                >
                    <DocumentFrame key={preview.sendId ?? 'draft'} html={preview.html} title={quotation.name} className="h-[calc(100svh-17rem)] min-h-[30rem]" />
                </SectionCard>

                <div className="flex flex-col gap-6">
                    <SectionCard icon={InfoIcon} title={t('quotations.show.details')}>
                        <DetailList
                            columns={1}
                            rows={[
                                {
                                    label: t('quotations.fields.for'),
                                    value: quotation.recipientName && (
                                        <span className="flex flex-col gap-0.5">
                                            <span dir="auto">{quotation.recipientName}</span>
                                            <RecipientKindTag kind={quotation.recipientKind} />
                                        </span>
                                    ),
                                },
                                { label: t('quotations.fields.phone'), value: quotation.recipientPhone && <span dir="ltr">{quotation.recipientPhone}</span> },
                                { label: t('quotations.fields.email'), value: quotation.recipientEmail && <span dir="ltr">{quotation.recipientEmail}</span> },
                                { label: t('quotations.fields.type'), value: quotation.type },
                                { label: t('quotations.fields.createdBy'), value: quotation.createdBy && `${quotation.createdBy} · ${sentAt(quotation.createdAt)}` },
                            ]}
                        />
                    </SectionCard>

                    <SectionCard icon={HistoryIcon} title={t('quotations.show.history')} description={sends.length > 0 ? t('quotations.show.historyHint', { count: sends.length }) : t('quotations.show.historyEmpty')}>
                        {sends.length === 0 ? (
                            <p className="text-sm text-muted-foreground">{t('quotations.show.neverSent')}</p>
                        ) : (
                            <ol className="-my-1 flex flex-col divide-y divide-slate-200 dark:divide-border">
                                {sends.map((send) => (
                                    <li key={send.id} className={cn('flex flex-col gap-2.5 py-4 first:pt-1 last:pb-1', send.id === preview.sendId && sends.length > 1 && '-mx-3 rounded-xl bg-blue-50/60 px-3 dark:bg-muted/40')}>
                                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                                            <span className="font-semibold text-heading">{sentAt(send.sentAt)}</span>
                                            {send.sentBy && <span className="text-xs text-muted-foreground">{t('quotations.show.sentBy', { name: send.sentBy })}</span>}
                                        </div>
                                        <div className="flex flex-col gap-1">
                                            <span className="flex flex-wrap items-center gap-x-2">
                                                <span dir="auto" className="font-medium">
                                                    {send.recipientName}
                                                </span>
                                                <RecipientKindTag kind={send.recipientKind} />
                                            </span>
                                            <SentVia send={send} />
                                        </div>
                                        <p className={cn('flex items-center gap-1.5 text-xs', send.openCount > 0 ? 'font-medium text-success' : 'text-muted-foreground')}>
                                            <EyeIcon className="size-3.5" />
                                            {send.openCount > 0 ? t('quotations.show.opened', { count: send.openCount, date: sentAt(send.lastOpenedAt) }) : t('quotations.show.notOpened')}
                                        </p>
                                        <div className="flex flex-wrap gap-1.5">
                                            <Button variant="soft" size="sm" nativeButton={false} render={<a href={send.pdfUrl} target="_blank" rel="noopener noreferrer" />}>
                                                <FileTextIcon data-icon="inline-start" />
                                                {t('quotations.actions.pdf')}
                                            </Button>
                                            {sends.length > 1 && send.id !== preview.sendId && (
                                                <Button variant="outline" size="sm" onClick={() => showVersion(send)}>
                                                    <EyeIcon data-icon="inline-start" />
                                                    {t('quotations.actions.showVersion')}
                                                </Button>
                                            )}
                                            {send.whatsappUrl && (
                                                <Button variant="outline" size="sm" nativeButton={false} render={<a href={send.whatsappUrl} target="_blank" rel="noopener noreferrer" />}>
                                                    <MessageCircleIcon data-icon="inline-start" className="text-emerald-600" />
                                                    {t('quotations.send.whatsapp')}
                                                </Button>
                                            )}
                                            <Button variant="outline" size="sm" onClick={() => copyLink(send)}>
                                                {copiedId === send.id ? <CheckIcon data-icon="inline-start" className="text-success" /> : <LinkIcon data-icon="inline-start" />}
                                                {t(copiedId === send.id ? 'quotations.actions.copied' : 'quotations.actions.copyLink')}
                                            </Button>
                                        </div>
                                    </li>
                                ))}
                            </ol>
                        )}
                    </SectionCard>
                </div>
            </div>

            <ActionDialog
                open={isDeleteOpen}
                onOpenChange={setIsDeleteOpen}
                title={t('quotations.delete.title', { number: quotation.number })}
                description={t('quotations.delete.description')}
                submitLabel={t('quotations.actions.delete')}
                destructive
                processing={isDeleting}
                onSubmit={() => router.delete(route('quotations.destroy', quotation.id), { onStart: () => setIsDeleting(true), onFinish: () => setIsDeleting(false) })}
            />

            <Dialog open={confirmed !== null} onOpenChange={(open) => !open && closeConfirmed()}>
                {confirmed && (
                    <DialogContent className="sm:max-w-md">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2.5">
                                <CircleCheckIcon className="size-6 text-success" />
                                {t('quotations.sent.title')}
                            </DialogTitle>
                            <DialogDescription>{t('quotations.sent.description', { number: quotation.number })}</DialogDescription>
                        </DialogHeader>

                        {confirmed.byEmail && (
                            <p className="flex items-start gap-3 rounded-xl bg-blue-50/70 p-3.5 text-sm ring-1 ring-brand-blue/15 dark:bg-muted/40">
                                <MailIcon className="mt-0.5 size-5 shrink-0 text-brand-royal dark:text-brand-cyan" />
                                <span>{t('quotations.sent.email', { email: confirmed.recipientEmail })}</span>
                            </p>
                        )}

                        {confirmed.whatsappSent && (
                            <p className="flex items-start gap-3 rounded-xl bg-emerald-50 p-3.5 text-sm ring-1 ring-emerald-600/20 dark:bg-muted/40">
                                <MessageCircleIcon className="mt-0.5 size-5 shrink-0 text-emerald-600" />
                                <span>{t('quotations.sent.whatsappDirect', { phone: confirmed.recipientPhone })}</span>
                            </p>
                        )}

                        {confirmed.whatsappUrl && (
                            <div className="flex flex-col gap-3 rounded-xl bg-emerald-50 p-3.5 text-sm ring-1 ring-emerald-600/20 dark:bg-muted/40">
                                <p className="flex items-start gap-3">
                                    <MessageCircleIcon className="mt-0.5 size-5 shrink-0 text-emerald-600" />
                                    <span>{t('quotations.sent.whatsapp', { phone: confirmed.recipientPhone })}</span>
                                </p>
                                <WhatsAppButton url={confirmed.whatsappUrl}>{t('quotations.sent.openWhatsapp')}</WhatsAppButton>
                            </div>
                        )}

                        <DialogFooter>
                            <DialogClose render={<Button type="button" variant="outline" />}>{t('quotations.sent.done')}</DialogClose>
                        </DialogFooter>
                    </DialogContent>
                )}
            </Dialog>
        </DashboardLayout>
    );
}
