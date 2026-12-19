import FlashMessages from '@/Components/FlashMessages';
import { ChoiceField, TextField } from '@/Components/FormFields';
import { CANCEL_PILL, FormActions, SAVE_PILL } from '@/Components/FormShell';
import PageHeader from '@/Components/PageHeader';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FieldGroup } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { useTranslation } from '@/hooks/use-translation';
import { AUTHOR_BLANKS, DATE_BLANKS, NUMBER_BLANKS, recipientBlanks, recipientDetailOf } from '@/lib/quotation-html';
import { makeQuotationPdf } from '@/lib/quotation-pdf';
import { cn } from '@/lib/utils';
import { Head, Link, router, usePage } from '@inertiajs/react';
import { CircleAlertIcon, CircleCheckIcon, FileDownIcon, HistoryIcon, SaveIcon, SendIcon, TextCursorInputIcon, UserRoundIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import DocumentEditor from './Partials/DocumentEditor';
import { KIND_ICONS, QuotationStatusBadge, RECIPIENT_KINDS } from './Partials/QuotationBadges';
import SendDialog from './Partials/SendDialog';

/** The fields whose problems are told beside the buttons, in the order they are looked at. */
const CHECKED_FIELDS = ['name', 'recipient_name', 'recipient_phone', 'recipient_email', 'recipient_kind', 'landlord_id', 'client_id', 'content_html', 'quotation_type_id'];

/** A titled group of fields in the column beside the page. */
function Panel({ icon: Icon, title, hint, children }) {
    return (
        <Card className="gap-4 px-(--card-spacing)">
            <div className="flex flex-col gap-1">
                <h2 className="flex items-center gap-2.5 font-display text-[1.0625rem] font-extrabold tracking-tight text-heading">
                    <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-brand-royal ring-1 ring-brand-blue/15 dark:bg-muted dark:text-brand-cyan">
                        <Icon className="size-4" />
                    </span>
                    {title}
                </h2>
                {hint && <p className="text-sm text-pretty text-muted-foreground">{hint}</p>}
            </div>
            {children}
        </Card>
    );
}

/**
 * Writing a quotation: its type's template opens as a page that is edited
 * as it looks, with the quotation's name, who it is for and the template's
 * blanks in the column beside it. Save keeps it (as a draft until it is
 * sent); Send saves whatever was changed, then makes the PDF from the page
 * as it is, sends it by WhatsApp, email or both, and keeps that copy in
 * the history. Save & download saves it and hands its PDF to the browser
 * to keep, without sending anything. Saving first settles a new
 * quotation's number before its PDF is made, and means nothing is ever
 * left unsaved by sending or downloading. What
 * stops a save (such as a missing name) is told beside the buttons.
 * `recipients` are the landlords and client companies on file.
 * `whatsappNumber` is the company's connected WhatsApp number, which sends
 * the PDF into the chat by itself; without one, WhatsApp opens with a link.
 * `prepared` is what ECScout filled in for a new quotation (see
 * AssistantDraft), still to be checked and saved like any other change.
 */
export default function Editor({ quotation, prepared, type, html, number, recipients, company, whatsappNumber, author, today }) {
    const { t, tOr, formatDate } = useTranslation();
    const { errors } = usePage().props;
    const editor = useRef(null);
    const [data, setData] = useState({
        name: quotation?.name ?? prepared?.name ?? '',
        recipient_kind: quotation?.recipient_kind ?? prepared?.recipient_kind ?? 'company',
        landlord_id: quotation?.landlord_id ?? null,
        client_id: quotation?.client_id ?? null,
        recipient_name: quotation?.recipient_name ?? '',
        recipient_phone: quotation?.recipient_phone ?? '',
        recipient_email: quotation?.recipient_email ?? '',
    });
    const [blanks, setBlanks] = useState([]);
    const [isDirty, setIsDirty] = useState(false);
    const [busy, setBusy] = useState(null);
    const [isSendOpen, setIsSendOpen] = useState(() => Boolean(quotation) && new URLSearchParams(window.location.search).has('send'));
    const [sendProblem, setSendProblem] = useState(null);
    const [isDownloadWanted, setIsDownloadWanted] = useState(false);
    const [downloadProblem, setDownloadProblem] = useState(null);
    const title = quotation ? number : t('quotations.editor.newTitle');
    const onFile = recipients[data.recipient_kind] ?? [];
    // Blanks that follow "Who is it for" and the quotation's number are filled for the user, so they are not asked for again.
    const askedBlanks = blanks.filter((blank) => !recipientDetailOf(blank.key) && !NUMBER_BLANKS.includes(blank.key));
    // While the send window is open it shows what is wrong itself.
    const problem = isSendOpen ? null : (CHECKED_FIELDS.map((field) => errors[field]).find(Boolean) ?? downloadProblem);

    const fill = (keys, value) => keys.forEach((key) => editor.current?.fillBlank(key, value ?? ''));

    const change = (changes) => {
        setData((current) => ({ ...current, ...changes }));
        setIsDirty(true);
    };

    /** Change who the quotation is for, and the blanks of the page that carry their name, phone or email. */
    const changeRecipient = (changes) => {
        change(Object.fromEntries(Object.entries(changes).map(([detail, value]) => [`recipient_${detail}`, value])));

        Object.entries(changes).forEach(([detail, value]) => {
            fill(blanks.filter((blank) => recipientDetailOf(blank.key) === detail).map((blank) => blank.key), value);
        });
    };

    /** A name matching someone on file brings their number and email, and ties the quotation to their record. */
    const changeName = (name, kind = data.recipient_kind) => {
        const match = (recipients[kind] ?? []).find((person) => person.name.trim().toLowerCase() === name.trim().toLowerCase());

        change({ landlord_id: kind === 'landlord' ? (match?.id ?? null) : null, client_id: kind === 'company' ? (match?.id ?? null) : null });
        changeRecipient({
            name,
            ...(match?.phone ? { phone: match.phone } : {}),
            ...(match?.email ? { email: match.email } : {}),
        });
    };

    const changeKind = (kind) => {
        change({ recipient_kind: kind });
        changeName(data.recipient_name, kind);
    };

    const onReady = () => {
        fill(NUMBER_BLANKS, number);

        if (!quotation) {
            fill(DATE_BLANKS, formatDate(today));
            fill(AUTHOR_BLANKS, author);
        }

        if (prepared) {
            Object.entries(prepared.blanks).forEach(([key, value]) => editor.current?.fillBlank(key, value));
            changeName(prepared.recipient_name, prepared.recipient_kind);
            Object.entries({ name: prepared.recipient_name, phone: prepared.recipient_phone, email: prepared.recipient_email }).forEach(([detail, value]) => {
                change({ [`recipient_${detail}`]: value ?? '' });
                fill(recipientBlanks(detail), value);
            });
        }

        // Filling these in on opening is not something the user has to save, unless ECScout wrote it for them.
        setIsDirty(Boolean(prepared));
    };

    // A new quotation's number is settled when it is first saved.
    useEffect(() => fill(NUMBER_BLANKS, number), [number]);

    useEffect(() => {
        if (!isDirty) {
            return undefined;
        }

        const warn = (event) => event.preventDefault();

        window.addEventListener('beforeunload', warn);

        return () => window.removeEventListener('beforeunload', warn);
    }, [isDirty]);

    /** Save the quotation, then open the send window (`send`), download its PDF (`download`) or stay (null). */
    const save = (then = null) => {
        // Only sending goes on at the server; the PDF to download is made here once the save is back.
        const payload = { ...data, quotation_type_id: type.id, content_html: editor.current.getHtml(), then: then === 'send' ? then : null };
        const options = {
            preserveScroll: true,
            preserveState: true,
            onStart: () => {
                setDownloadProblem(null);
                setBusy(then ?? 'draft');
            },
            onSuccess: () => {
                setIsDirty(false);
                setIsSendOpen(then === 'send');
                setIsDownloadWanted(then === 'download');
            },
            // The field that stopped the save is brought into view with the cursor in it.
            onError: (failed) => document.getElementById(CHECKED_FIELDS.find((field) => failed[field]) ?? '')?.focus(),
            onFinish: () => setBusy(null),
        };

        if (quotation) {
            router.put(route('quotations.update', quotation.id), payload, options);
        } else {
            router.post(route('quotations.store'), payload, options);
        }
    };

    /** Make the PDF from the page as it stands and hand it to the browser to keep, named after the quotation. */
    const download = async () => {
        setDownloadProblem(null);
        setBusy('download');

        try {
            const { blob, missingPictures } = await makeQuotationPdf(editor.current.getHtml(), { title: `${number} ${data.name}`.trim() });

            if (missingPictures > 0) {
                setDownloadProblem(t('quotations.send.missingPictures', { count: missingPictures }));

                return;
            }

            const words = data.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
            const link = document.createElement('a');

            link.href = URL.createObjectURL(blob);
            link.download = `${[number, words].filter(Boolean).join('-')}.pdf`;
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(link.href), 30_000);
        } catch {
            setDownloadProblem(t('quotations.send.pdfFailed'));
        } finally {
            setBusy(null);
        }
    };

    // The PDF asked for with a save is made once the save is back, so it carries the number the quotation was given.
    useEffect(() => {
        if (isDownloadWanted && quotation) {
            setIsDownloadWanted(false);
            download();
        }
    }, [isDownloadWanted, quotation, number]);

    /** Make the PDF from the page as it stands and send it. */
    const send = async ({ byWhatsapp, byEmail, message }) => {
        setSendProblem(null);
        setBusy('send');

        try {
            const content = editor.current.getHtml();
            const { blob, pages, missingPictures, emailPictures } = await makeQuotationPdf(content, { title: `${number} ${data.name}`.trim(), withEmailPictures: byEmail });

            if (missingPictures > 0) {
                setSendProblem(t('quotations.send.missingPictures', { count: missingPictures }));
                setBusy(null);

                return;
            }

            router.post(
                route('quotations.send', quotation.id),
                {
                    ...data,
                    content_html: content,
                    by_whatsapp: byWhatsapp,
                    by_email: byEmail,
                    message,
                    pages,
                    pdf: new File([blob], 'quotation.pdf', { type: 'application/pdf' }),
                    // The email shows the quotation itself: its pages, as pictures, in the body.
                    page_images: emailPictures.map((picture, index) => new File([picture], `page-${index + 1}.jpg`, { type: 'image/jpeg' })),
                },
                { forceFormData: true, preserveScroll: true, preserveState: true, onSuccess: () => setIsDirty(false), onFinish: () => setBusy(null) },
            );
        } catch {
            setSendProblem(t('quotations.send.pdfFailed'));
            setBusy(null);
        }
    };

    const focusBlank = (key) => {
        const detail = recipientDetailOf(key);

        document.getElementById(detail ? `recipient_${detail}` : `blank-${key}`)?.focus();
    };

    return (
        <DashboardLayout>
            <Head title={title} />

            <form
                noValidate
                className="flex flex-1 flex-col gap-5"
                onSubmit={(event) => {
                    event.preventDefault();
                    save();
                }}
            >
                <PageHeader
                    breadcrumbs={[{ label: t('quotations.title'), href: route('quotations.index') }, { label: title }]}
                    title={title}
                    badge={quotation && <QuotationStatusBadge status={quotation.status} />}
                    description={t('quotations.editor.description', { type: type.name })}
                    actions={
                        quotation?.sendCount > 0 && (
                            <Button variant="outline" nativeButton={false} render={<Link href={route('quotations.show', quotation.id)} />}>
                                <HistoryIcon data-icon="inline-start" />
                                {t('quotations.editor.history', { count: quotation.sendCount })}
                            </Button>
                        )
                    }
                />

                <FlashMessages />

                <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_23rem] 2xl:grid-cols-[minmax(0,1fr)_25rem]">
                    <DocumentEditor
                        ref={editor}
                        html={html}
                        fillsBlanks
                        onReady={onReady}
                        onChange={() => setIsDirty(true)}
                        onBlanksChange={setBlanks}
                        onBlankClick={focusBlank}
                        className="h-[calc(100svh-18.5rem)] min-h-[30rem]"
                    />

                    <aside className="flex flex-col gap-4 xl:h-[calc(100svh-18.5rem)] xl:min-h-[30rem] xl:overflow-y-auto xl:pe-1 xl:pb-1 [&>*]:shrink-0">
                        <Panel icon={SaveIcon} title={t('quotations.editor.about')}>
                            <TextField
                                id="name"
                                label={t('quotations.fields.name')}
                                placeholder={t('quotations.fields.namePlaceholder')}
                                maxLength={160}
                                value={data.name}
                                onChange={(name) => change({ name })}
                                error={errors.name}
                            />
                        </Panel>

                        <Panel icon={UserRoundIcon} title={t('quotations.editor.recipient')}>
                            <FieldGroup>
                                <ChoiceField
                                    id="recipient_kind"
                                    label={t('quotations.fields.kind')}
                                    value={data.recipient_kind}
                                    onChange={changeKind}
                                    options={RECIPIENT_KINDS.map((kind) => ({ value: kind, label: t(`quotations.kinds.${kind}`), icon: KIND_ICONS[kind] }))}
                                    error={errors.recipient_kind}
                                />
                                <TextField
                                    id="recipient_name"
                                    label={t(`quotations.fields.recipientName.${data.recipient_kind}`)}
                                    description={onFile.length > 0 ? t('quotations.fields.recipientNameHint') : undefined}
                                    list="recipients-on-file"
                                    autoComplete="off"
                                    maxLength={160}
                                    value={data.recipient_name}
                                    onChange={(name) => changeName(name)}
                                    error={errors.recipient_name}
                                />
                                <datalist id="recipients-on-file">
                                    {onFile.map((person) => (
                                        <option key={person.id} value={person.name} />
                                    ))}
                                </datalist>
                                <TextField
                                    id="recipient_phone"
                                    type="tel"
                                    dir="ltr"
                                    label={t('quotations.fields.phone')}
                                    placeholder="+971 50 123 4567"
                                    maxLength={30}
                                    value={data.recipient_phone}
                                    onChange={(phone) => changeRecipient({ phone })}
                                    error={isSendOpen ? undefined : errors.recipient_phone}
                                />
                                <TextField
                                    id="recipient_email"
                                    type="email"
                                    dir="ltr"
                                    label={t('quotations.fields.email')}
                                    placeholder="name@company.com"
                                    maxLength={255}
                                    value={data.recipient_email}
                                    onChange={(email) => changeRecipient({ email })}
                                    error={isSendOpen ? undefined : errors.recipient_email}
                                />
                            </FieldGroup>
                        </Panel>

                        <Panel icon={TextCursorInputIcon} title={t('quotations.editor.blanks')} hint={askedBlanks.length > 0 ? t('quotations.editor.blanksHint') : t('quotations.editor.noBlanks')}>
                            {askedBlanks.length > 0 && (
                                <FieldGroup>
                                    {askedBlanks.map((blank) => (
                                        <TextField
                                            key={blank.key}
                                            id={`blank-${blank.key}`}
                                            dir="auto"
                                            label={tOr(`quotations.blanks.${blank.key}`, blank.label)}
                                            value={blank.value}
                                            onChange={(value) => {
                                                setBlanks((current) => current.map((other) => (other.key === blank.key ? { ...other, value } : other)));
                                                editor.current.fillBlank(blank.key, value);
                                            }}
                                            onFocus={() => editor.current?.markBlank(blank.key)}
                                            onBlur={() => editor.current?.markBlank(null)}
                                        />
                                    ))}
                                </FieldGroup>
                            )}
                        </Panel>
                    </aside>
                </div>

                <FormActions>
                    {problem ? (
                        <p role="alert" className="me-auto flex min-w-0 items-center gap-2 text-sm font-semibold text-destructive max-sm:w-full">
                            <CircleAlertIcon className="size-4 shrink-0" />
                            {problem}
                        </p>
                    ) : (
                        <p role="status" className="me-auto hidden min-w-0 items-center gap-2 text-sm text-muted-foreground sm:flex">
                            {isDirty ? (
                                <>
                                    <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-amber-500" />
                                    {t('quotations.editor.unsaved')}
                                </>
                            ) : (
                                quotation && (
                                    <>
                                        <CircleCheckIcon className="size-4 shrink-0 text-success" />
                                        {t('quotations.editor.saved')}
                                    </>
                                )
                            )}
                        </p>
                    )}
                    <Button variant="outline" nativeButton={false} className={cn(CANCEL_PILL, 'max-sm:hidden')} render={<Link href={quotation ? route('quotations.show', quotation.id) : route('quotations.index')} />}>
                        {t('leasing.common.cancel')}
                    </Button>
                    <Button type="submit" variant="outline" className={CANCEL_PILL} disabled={busy !== null}>
                        {busy === 'draft' ? <Spinner data-icon="inline-start" /> : <SaveIcon data-icon="inline-start" />}
                        {t('quotations.editor.save')}
                    </Button>
                    <Button type="button" variant="outline" className={CANCEL_PILL} disabled={busy !== null} onClick={() => (quotation && !isDirty ? download() : save('download'))}>
                        {busy === 'download' ? <Spinner data-icon="inline-start" /> : <FileDownIcon data-icon="inline-start" />}
                        {t('quotations.editor.saveAndDownload')}
                    </Button>
                    <Button type="button" className={SAVE_PILL} disabled={busy !== null} onClick={() => (quotation && !isDirty ? setIsSendOpen(true) : save('send'))}>
                        {busy === 'send' && !isSendOpen ? <Spinner data-icon="inline-start" /> : <SendIcon data-icon="inline-start" className="rtl:-scale-x-100" />}
                        {t('quotations.editor.send')}
                    </Button>
                </FormActions>
            </form>

            {quotation && isSendOpen && (
                <SendDialog
                    open
                    onOpenChange={(open) => {
                        setIsSendOpen(open);
                        setSendProblem(null);
                    }}
                    number={number}
                    recipient={{ name: data.recipient_name, phone: data.recipient_phone, email: data.recipient_email }}
                    onRecipientChange={(detail, value) => changeRecipient({ [detail]: value })}
                    whatsappNumber={whatsappNumber}
                    defaultMessage={t('quotations.send.defaultMessage', { name: data.recipient_name || t('quotations.send.customer'), number, author, company: company.name })}
                    emptyBlanks={blanks.filter((blank) => blank.value.trim() === '').map((blank) => tOr(`quotations.blanks.${blank.key}`, blank.label))}
                    errors={errors}
                    problem={sendProblem}
                    processing={busy === 'send'}
                    onSend={send}
                />
            )}
        </DashboardLayout>
    );
}
