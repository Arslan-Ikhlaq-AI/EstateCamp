import { BrandMark } from '@/Components/BrandLogo';
import { SAVE_PILL } from '@/Components/FormShell';
import { TextareaField } from '@/Components/FormFields';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { useSentAt } from '@/hooks/use-sent-at';
import { useTranslation } from '@/hooks/use-translation';
import { getInitials } from '@/lib/format';
import { cn } from '@/lib/utils';
import AttachFiles from '@/Pages/Help/Partials/AttachFiles';
import { useForm } from '@inertiajs/react';
import { FileTextIcon, SendIcon } from 'lucide-react';

/**
 * One message with its photos and files: the reader's own (`isMine`) at the
 * end of the line, the other side's at the start.
 */
function Message({ message, isMine }) {
    const { t } = useTranslation();
    const sentAt = useSentAt();
    const name = message.author ?? t(message.isFromTeam ? 'help.tickets.team' : 'help.tickets.formerUser');

    return (
        <li className={cn('flex max-w-3xl items-start gap-3', isMine && 'ms-auto flex-row-reverse')}>
            {message.isFromTeam ? (
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white ring-1 ring-slate-200">
                    <BrandMark className="size-7" />
                </span>
            ) : (
                <Avatar className="size-10">
                    <AvatarFallback className="bg-brand-gradient text-xs font-bold text-white">{getInitials(name)}</AvatarFallback>
                </Avatar>
            )}
            <div className={cn('flex min-w-0 flex-col gap-1.5', isMine && 'items-end')}>
                <span className="px-1 text-sm text-muted-foreground">
                    <span dir="auto" className="font-semibold text-foreground">
                        {message.isFromTeam ? t('help.tickets.teamMember', { name }) : name}
                    </span>{' '}
                    · {sentAt(message.sentAt)}
                </span>
                <p
                    dir="auto"
                    className={cn(
                        'rounded-2xl px-4 py-3 text-[0.9375rem] leading-relaxed break-words whitespace-pre-line',
                        isMine ? 'rounded-se-md bg-brand-royal text-white' : 'rounded-ss-md bg-muted text-foreground',
                    )}
                >
                    {message.body}
                </p>
                {message.files.length > 0 && (
                    <ul className={cn('flex flex-wrap gap-2', isMine && 'justify-end')}>
                        {message.files.map((file) => (
                            <li key={file.id}>
                                <a
                                    href={file.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={t('help.tickets.openFile', { name: file.name })}
                                    className="flex overflow-hidden rounded-xl ring-1 ring-border outline-none hover:ring-brand-blue/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                                >
                                    {file.isImage ? (
                                        <img src={file.url} alt="" loading="lazy" className="h-28 w-40 object-cover" />
                                    ) : (
                                        <span className="flex items-center gap-2 px-3 py-2 text-sm">
                                            <FileTextIcon className="size-4 text-muted-foreground" />
                                            <span dir="auto" className="max-w-48 truncate">
                                                {file.name}
                                            </span>
                                        </span>
                                    )}
                                </a>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </li>
    );
}

/**
 * Everything said on a ticket, and the box to write the next message, sent
 * to `replyRoute`. `isTeam` reads it from the EstateCamp team's side.
 */
export default function TicketThread({ ticket, replyRoute, maxFiles, isTeam = false }) {
    const { t } = useTranslation();
    const { data, setData, post, processing, errors, reset } = useForm({ body: '', files: [] });

    const send = (event) => {
        event.preventDefault();
        post(route(replyRoute, ticket.id), { preserveScroll: true, onSuccess: () => reset() });
    };

    return (
        // The space below keeps Send clear of the chat button in the corner.
        <Card className="mb-16 gap-0 py-0">
            <ul className="flex flex-col gap-6 px-4 py-6 sm:px-6">
                {ticket.messages.map((message) => (
                    <Message key={message.id} message={message} isMine={message.isFromTeam === isTeam} />
                ))}
            </ul>
            <form onSubmit={send} noValidate className="flex flex-col gap-4 border-t bg-slate-50/60 px-4 py-5 sm:px-6 dark:bg-muted/30">
                <TextareaField
                    id="reply-body"
                    label={t(isTeam ? 'help.form.answer' : ticket.status === 'resolved' ? 'help.form.writeAgain' : 'help.form.reply')}
                    placeholder={t('help.form.replyPlaceholder')}
                    rows={4}
                    maxLength={5000}
                    value={data.body}
                    onChange={(body) => setData('body', body)}
                    error={errors.body}
                />
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <AttachFiles files={data.files} onChange={(files) => setData('files', files)} max={maxFiles} errors={errors} />
                    <Button type="submit" disabled={processing} className={cn(SAVE_PILL, 'ms-auto')}>
                        {processing ? <Spinner data-icon="inline-start" /> : <SendIcon data-icon="inline-start" className="rtl:-scale-x-100" />}
                        {t('help.form.send')}
                    </Button>
                </div>
            </form>
        </Card>
    );
}
