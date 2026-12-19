import FlashMessages from '@/Components/FlashMessages';
import { TextField, TextareaField } from '@/Components/FormFields';
import { CANCEL_PILL, FormActions, SAVE_PILL } from '@/Components/FormShell';
import PageHeader from '@/Components/PageHeader';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FieldError, FieldGroup } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { useTranslation } from '@/hooks/use-translation';
import { READY_BLANKS, blankKey, blankLabel, templateBlanks } from '@/lib/quotation-html';
import { cn } from '@/lib/utils';
import { Head, Link, router, usePage } from '@inertiajs/react';
import { ClipboardPasteIcon, CodeIcon, LayoutTemplateIcon, PlusIcon, SparklesIcon, TextCursorInputIcon, UploadIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import DocumentEditor from '../Partials/DocumentEditor';
import { starterTemplate } from '../Partials/starter-template';

/** The largest HTML file taken as a template, as the server allows. */
const MAX_TEMPLATE_LENGTH = 5_000_000;

/** A titled group in the column beside the template. */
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

/** One of the three ways to bring a template in, as a large button. */
function StartOption({ icon: Icon, title, hint, onClick, isRecommended }) {
    const { t } = useTranslation();

    return (
        <button
            type="button"
            onClick={onClick}
            className="group flex flex-col items-start gap-3 rounded-2xl bg-card p-5 text-start shadow-(--card-shadow) ring-1 ring-slate-200 outline-none transition-[box-shadow,translate] hover:-translate-y-0.5 hover:ring-brand-blue/40 focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:hover:translate-y-0 dark:ring-border"
        >
            <span className="flex w-full items-center justify-between gap-2">
                <span aria-hidden="true" className="flex size-11 items-center justify-center rounded-xl bg-blue-50 text-brand-royal ring-1 ring-brand-blue/15 group-hover:bg-brand-royal group-hover:text-white dark:bg-muted dark:text-brand-cyan">
                    <Icon className="size-5" />
                </span>
                {isRecommended && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200">{t('quotations.types.start.easiest')}</span>}
            </span>
            <span className="font-display text-base font-extrabold tracking-tight text-heading">{title}</span>
            <span className="text-sm text-pretty text-muted-foreground">{hint}</span>
        </button>
    );
}

/**
 * Adding or changing a type of quotation: its name, what it is for, and
 * its template. The template comes from an HTML file, from HTML pasted in,
 * or from the ready-made quotation; it then shows as a page that is edited
 * as it looks. Blanks (`{{client_name}}`) are put in from the column beside
 * the page, where the ones the template has are listed. `company` is the
 * name and currency the ready-made template starts with.
 */
export default function Form({ type, company }) {
    const { t, tOr, dir } = useTranslation();
    const { errors } = usePage().props;
    const editor = useRef(null);
    const fileRef = useRef(null);
    const blanksTimer = useRef(null);
    const [name, setName] = useState(type?.name ?? '');
    const [description, setDescription] = useState(type?.description ?? '');
    const [template, setTemplate] = useState(type?.templateHtml ?? null);
    const [blanks, setBlanks] = useState([]);
    const [ownBlank, setOwnBlank] = useState('');
    const [code, setCode] = useState(null);
    const [fileError, setFileError] = useState(null);
    const [isSaving, setIsSaving] = useState(false);
    const title = type ? t('quotations.types.editTitle', { name: type.name }) : t('quotations.types.add');
    const labelOf = (key) => tOr(`quotations.blanks.${key}`, blankLabel(key));

    /** Show `html` as the template, in the editor already open or in a new one. */
    const showTemplate = (html) => {
        if (template === null) {
            setTemplate(html);
        } else {
            editor.current?.load(html);
        }
    };

    const readBlanks = () => {
        clearTimeout(blanksTimer.current);
        blanksTimer.current = setTimeout(() => editor.current && setBlanks(templateBlanks(editor.current.getHtml())), 300);
    };

    useEffect(() => () => clearTimeout(blanksTimer.current), []);

    const readFile = async (file) => {
        if (!file) {
            return;
        }

        const html = await file.text();

        if (html.length > MAX_TEMPLATE_LENGTH) {
            setFileError(t('quotations.types.fileTooLarge'));
        } else if (!/<[a-z!][\s\S]*>/i.test(html)) {
            setFileError(t('quotations.types.fileNotHtml'));
        } else {
            setFileError(null);
            showTemplate(html);
        }
    };

    const insertBlank = (key) => {
        if (key) {
            editor.current?.insertText(`{{${key}}}`);
        }
    };

    const save = () => {
        const payload = { name, description, template_html: editor.current?.getHtml() ?? '' };
        const options = { preserveScroll: true, preserveState: true, onStart: () => setIsSaving(true), onFinish: () => setIsSaving(false) };

        if (type) {
            router.put(route('quotation-types.update', type.id), payload, options);
        } else {
            router.post(route('quotation-types.store'), payload, options);
        }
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
                    breadcrumbs={[{ label: t('quotations.title'), href: route('quotations.index') }, { label: t('quotations.types.title'), href: route('quotation-types.index') }, { label: title }]}
                    title={title}
                    description={t('quotations.types.formDescription')}
                />

                <FlashMessages />

                <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_23rem] 2xl:grid-cols-[minmax(0,1fr)_25rem]">
                    {template === null ? (
                        <div className="flex flex-col gap-4">
                            <div className="flex flex-col gap-1">
                                <h2 className="font-display text-xl font-extrabold tracking-tight text-heading">{t('quotations.types.start.title')}</h2>
                                <p className="text-[0.9375rem] text-muted-foreground">{t('quotations.types.start.hint')}</p>
                            </div>
                            <div className="grid gap-4 md:grid-cols-3">
                                <StartOption icon={UploadIcon} title={t('quotations.types.start.upload')} hint={t('quotations.types.start.uploadHint')} onClick={() => fileRef.current.click()} />
                                <StartOption icon={ClipboardPasteIcon} title={t('quotations.types.start.paste')} hint={t('quotations.types.start.pasteHint')} onClick={() => setCode('')} />
                                <StartOption
                                    icon={SparklesIcon}
                                    title={t('quotations.types.start.ready')}
                                    hint={t('quotations.types.start.readyHint')}
                                    onClick={() => showTemplate(starterTemplate(t, dir, company))}
                                    isRecommended
                                />
                            </div>
                            <FieldError>{fileError ?? errors.template_html}</FieldError>
                        </div>
                    ) : (
                        <div className="flex min-w-0 flex-col gap-2">
                            <DocumentEditor ref={editor} html={template} onReady={readBlanks} onChange={readBlanks} className="h-[calc(100svh-18.5rem)] min-h-[30rem]" />
                            <FieldError>{fileError ?? errors.template_html}</FieldError>
                        </div>
                    )}

                    <aside className="flex flex-col gap-4 xl:h-[calc(100svh-18.5rem)] xl:min-h-[30rem] xl:overflow-y-auto xl:pe-1 xl:pb-1 [&>*]:shrink-0">
                        <Panel icon={LayoutTemplateIcon} title={t('quotations.types.about')}>
                            <FieldGroup>
                                <TextField id="name" label={t('quotations.types.name')} placeholder={t('quotations.types.namePlaceholder')} maxLength={120} value={name} onChange={setName} error={errors.name} />
                                <TextareaField
                                    id="description"
                                    label={t('quotations.types.what')}
                                    placeholder={t('quotations.types.whatPlaceholder')}
                                    optional
                                    rows={2}
                                    maxLength={255}
                                    value={description}
                                    onChange={setDescription}
                                    error={errors.description}
                                />
                            </FieldGroup>
                        </Panel>

                        {template !== null && (
                            <>
                                <Panel icon={TextCursorInputIcon} title={t('quotations.types.blanks.title')} hint={t('quotations.types.blanks.hint')}>
                                    <div className="flex flex-col gap-2">
                                        <span className="text-sm font-semibold text-slate-800 dark:text-foreground">{t('quotations.types.blanks.ready')}</span>
                                        <div className="flex flex-wrap gap-1.5">
                                            {READY_BLANKS.map((key) => (
                                                <Button key={key} type="button" variant="soft" size="xs" onMouseDown={(event) => event.preventDefault()} onClick={() => insertBlank(key)}>
                                                    <PlusIcon data-icon="inline-start" />
                                                    {labelOf(key)}
                                                </Button>
                                            ))}
                                        </div>
                                        <p className="text-xs text-muted-foreground">{t('quotations.types.blanks.readyHint')}</p>
                                    </div>

                                    <div className="flex flex-col gap-2">
                                        <label htmlFor="own-blank" className="text-sm font-semibold text-slate-800 dark:text-foreground">
                                            {t('quotations.types.blanks.own')}
                                        </label>
                                        <div className="flex gap-2">
                                            <Input
                                                id="own-blank"
                                                dir="auto"
                                                maxLength={40}
                                                placeholder={t('quotations.types.blanks.ownPlaceholder')}
                                                value={ownBlank}
                                                onChange={(event) => setOwnBlank(event.target.value)}
                                                onKeyDown={(event) => {
                                                    if (event.key === 'Enter') {
                                                        event.preventDefault();
                                                        insertBlank(blankKey(ownBlank));
                                                        setOwnBlank('');
                                                    }
                                                }}
                                            />
                                            <Button
                                                type="button"
                                                variant="outline"
                                                disabled={blankKey(ownBlank) === ''}
                                                onMouseDown={(event) => event.preventDefault()}
                                                onClick={() => {
                                                    insertBlank(blankKey(ownBlank));
                                                    setOwnBlank('');
                                                }}
                                            >
                                                {t('quotations.types.blanks.put')}
                                            </Button>
                                        </div>
                                    </div>

                                    <div className="flex flex-col gap-2">
                                        <span className="text-sm font-semibold text-slate-800 dark:text-foreground">{t('quotations.types.blanks.found', { count: blanks.length })}</span>
                                        {blanks.length > 0 ? (
                                            <ul className="flex flex-wrap gap-1.5">
                                                {blanks.map((key) => (
                                                    <li key={key} dir="auto" className={cn('rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800 ring-1 ring-amber-200')}>
                                                        {labelOf(key)}
                                                    </li>
                                                ))}
                                            </ul>
                                        ) : (
                                            <p className="text-xs text-muted-foreground">{t('quotations.types.blanks.none')}</p>
                                        )}
                                    </div>
                                </Panel>

                                <Panel icon={CodeIcon} title={t('quotations.types.source.title')} hint={t('quotations.types.source.hint')}>
                                    <div className="flex flex-wrap gap-2">
                                        <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current.click()}>
                                            <UploadIcon data-icon="inline-start" />
                                            {t('quotations.types.source.replace')}
                                        </Button>
                                        <Button type="button" variant="outline" size="sm" onClick={() => setCode(editor.current?.getHtml() ?? '')}>
                                            <CodeIcon data-icon="inline-start" />
                                            {t('quotations.types.source.code')}
                                        </Button>
                                    </div>
                                </Panel>
                            </>
                        )}
                    </aside>
                </div>

                <FormActions>
                    <Button variant="outline" nativeButton={false} className={CANCEL_PILL} render={<Link href={route('quotation-types.index')} />}>
                        {t('leasing.common.cancel')}
                    </Button>
                    <Button type="submit" className={SAVE_PILL} disabled={isSaving}>
                        {isSaving && <Spinner data-icon="inline-start" />}
                        {type ? t('quotations.types.saveChanges') : t('quotations.types.save')}
                    </Button>
                </FormActions>
            </form>

            <input
                ref={fileRef}
                type="file"
                accept=".html,.htm,text/html"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => {
                    readFile(event.target.files?.[0]);
                    event.target.value = '';
                }}
            />

            <Dialog open={code !== null} onOpenChange={(open) => !open && setCode(null)}>
                <DialogContent className="sm:max-w-3xl">
                    <DialogHeader>
                        <DialogTitle>{t('quotations.types.code.title')}</DialogTitle>
                        <DialogDescription>{t('quotations.types.code.description')}</DialogDescription>
                    </DialogHeader>
                    <Textarea
                        dir="ltr"
                        rows={18}
                        spellCheck={false}
                        aria-label={t('quotations.types.code.title')}
                        placeholder="<!DOCTYPE html>…"
                        value={code ?? ''}
                        onChange={(event) => setCode(event.target.value)}
                        className="max-h-[60svh] font-mono text-xs leading-relaxed"
                    />
                    <DialogFooter>
                        <DialogClose render={<Button type="button" variant="outline" />}>{t('leasing.common.cancel')}</DialogClose>
                        <Button
                            type="button"
                            disabled={!code?.trim()}
                            onClick={() => {
                                showTemplate(code);
                                setCode(null);
                            }}
                        >
                            {t('quotations.types.code.use')}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </DashboardLayout>
    );
}
