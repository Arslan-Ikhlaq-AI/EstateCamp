import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Spinner } from '@/components/ui/spinner';
import { useTranslation } from '@/hooks/use-translation';
import { shrinkImage } from '@/lib/images';
import { EDITOR_ONLY, FRAME_SANDBOX, PAGE_WIDTH, fillBlank, frameHtml, readBlanks, serializeHtml, wrapBlanks } from '@/lib/quotation-html';
import { cn } from '@/lib/utils';
import axios from 'axios';
import {
    AArrowDownIcon,
    AArrowUpIcon,
    AlignCenterIcon,
    AlignLeftIcon,
    AlignRightIcon,
    BaselineIcon,
    BetweenHorizontalEndIcon,
    BoldIcon,
    ImagePlusIcon,
    ImageUpIcon,
    ItalicIcon,
    ListIcon,
    ListOrderedIcon,
    Redo2Icon,
    Trash2Icon,
    UnderlineIcon,
    Undo2Icon,
    ZoomInIcon,
    ZoomOutIcon,
} from 'lucide-react';
import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { useFit } from './DocumentFrame';

/**
 * What the editor shows on the page for itself: the blanks tinted yellow
 * (see-through, so white text on a dark band stays readable) with their
 * names while empty, and a frame around the picture chosen. Outlines and
 * backgrounds only, so nothing moves and the page is laid out exactly as
 * it will be sent.
 */
const EDITOR_STYLE = `
    [data-qf] { background: rgb(250 204 21 / 0.28); outline: 1px dashed #d97706; outline-offset: 1px; border-radius: 2px; cursor: pointer; }
    [data-qf]:empty::before { content: attr(data-qf-label); font-style: italic; font-weight: 400; opacity: 0.75; }
    [data-qf][${EDITOR_ONLY}-active] { background: rgb(250 204 21 / 0.5); outline: 2px solid #d97706; }
    img { cursor: pointer; }
    img[${EDITOR_ONLY}-selected] { outline: 3px solid #2563eb; outline-offset: 2px; }
`;

const TEXT_COLOURS = ['#111827', '#0b1a5c', '#1e40af', '#0f766e', '#15803d', '#b45309', '#b91c1c', '#6b7280'];

const MAX_UNDO_STEPS = 60;

/**
 * A button of the toolbar. It never takes the keyboard from the page, so
 * the text selected there stays selected while the button acts on it.
 */
function Tool({ label, icon: Icon, onClick, pressed, disabled, children }) {
    return (
        <Button
            type="button"
            variant="ghost"
            size={children ? 'sm' : 'icon-sm'}
            aria-label={label}
            title={label}
            aria-pressed={pressed}
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={onClick}
            className={cn('text-slate-700 dark:text-foreground', pressed && 'bg-blue-50 text-brand-royal dark:bg-muted')}
        >
            <Icon data-icon={children ? 'inline-start' : undefined} />
            {children}
        </Button>
    );
}

const Divider = () => <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-slate-200 dark:bg-border" />;

/**
 * The page of a quotation or a template, edited as it looks: click any
 * text and type, select text to style it, add or replace pictures, add
 * table rows. The page lives in a frame where nothing in it can run, laid
 * out at A4 width and scaled to the space given.
 *
 * With `fillsBlanks`, each `{{blank}}` in the text becomes a blank filled
 * from outside the page (see `fillBlank`), and `onBlanksChange` reports the
 * blanks and what they hold whenever the page changes; without it, they
 * stay as text, for editing a template. `onChange` fires on every change.
 *
 * The ref gives: `getHtml()` the page as HTML to save, `fillBlank(key,
 * value)`, `markBlank(key)` to show where a blank is, `insertText(text)`
 * at the cursor, and `load(html)` to replace the whole page.
 */
const DocumentEditor = forwardRef(function DocumentEditor({ html, fillsBlanks = false, onChange, onBlanksChange, onBlankClick, onReady, className }, ref) {
    const { t } = useTranslation();
    const frameRef = useRef(null);
    const paperRef = useRef(null);
    const fileRef = useRef(null);
    const pictureRef = useRef(null);
    const pictureAction = useRef('insert');
    const history = useRef({ stack: [], index: -1, timer: null });
    const callbacks = useRef({});
    const [page, setPage] = useState(() => ({ source: frameHtml(html), version: 0 }));
    const [marks, setMarks] = useState({ bold: false, italic: false, underline: false, inTable: false, canUndo: false, canRedo: false });
    const [hasPicture, setHasPicture] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const [error, setError] = useState(null);
    const { zoom, height } = useFit(paperRef, { inset: 16, minZoom: 0.5 });

    callbacks.current = { onChange, onBlanksChange, onBlankClick, onReady };

    const doc = () => frameRef.current?.contentDocument ?? null;

    /** The element the cursor is in. */
    const cursorElement = () => {
        const anchor = doc()?.getSelection()?.anchorNode;

        return anchor?.nodeType === Node.ELEMENT_NODE ? anchor : (anchor?.parentElement ?? null);
    };

    const syncMarks = () => {
        const document = doc();

        if (!document) {
            return;
        }

        const next = {
            bold: document.queryCommandState('bold'),
            italic: document.queryCommandState('italic'),
            underline: document.queryCommandState('underline'),
            inTable: Boolean(cursorElement()?.closest('tr')),
            canUndo: history.current.index > 0,
            canRedo: history.current.index < history.current.stack.length - 1,
        };

        setMarks((current) => (Object.keys(next).every((key) => current[key] === next[key]) ? current : next));
    };

    /** Keep the page as it is now as a step Undo can go back to. */
    const record = () => {
        const document = doc();
        const steps = history.current;

        clearTimeout(steps.timer);
        steps.timer = null;

        if (document && steps.stack[steps.index] !== document.body.innerHTML) {
            steps.stack.splice(steps.index + 1);
            steps.stack.push(document.body.innerHTML);
            steps.stack.splice(0, Math.max(0, steps.stack.length - MAX_UNDO_STEPS));
            steps.index = steps.stack.length - 1;
        }

        syncMarks();
    };

    /** Tell the page around the editor that something changed; typing is kept as an undo step once it pauses. */
    const changed = (recordNow = false) => {
        const document = doc();

        if (!document) {
            return;
        }

        if (recordNow) {
            record();
        } else {
            clearTimeout(history.current.timer);
            history.current.timer = setTimeout(record, 600);
        }

        callbacks.current.onChange?.();
        callbacks.current.onBlanksChange?.(readBlanks(document));
    };

    const choosePicture = (picture) => {
        pictureRef.current?.removeAttribute(`${EDITOR_ONLY}-selected`);
        pictureRef.current = picture;
        picture?.setAttribute(`${EDITOR_ONLY}-selected`, '');
        setHasPicture(Boolean(picture));
    };

    const restore = (index) => {
        const document = doc();
        const steps = history.current;

        if (!document || index < 0 || index >= steps.stack.length) {
            return;
        }

        steps.index = index;
        document.body.innerHTML = steps.stack[index];
        pictureRef.current = null;
        document.querySelectorAll(`[${EDITOR_ONLY}-selected]`).forEach((picture) => picture.removeAttribute(`${EDITOR_ONLY}-selected`));
        setHasPicture(false);
        syncMarks();
        callbacks.current.onChange?.();
        callbacks.current.onBlanksChange?.(readBlanks(document));
    };

    const undo = () => {
        // Typing not yet kept as a step is kept first, so Undo takes back exactly that.
        if (history.current.timer) {
            record();
        }

        restore(history.current.index - 1);
    };

    const redo = () => restore(history.current.index + 1);

    /** Put the cursor at the end of the page when it is not in the page at all. */
    const ensureCursor = () => {
        const document = doc();
        const selection = document.getSelection();

        frameRef.current.contentWindow.focus();

        if (selection.rangeCount === 0 || !document.body.contains(selection.anchorNode)) {
            const range = document.createRange();

            range.selectNodeContents(document.body);
            range.collapse(false);
            selection.removeAllRanges();
            selection.addRange(range);
        }

        return selection;
    };

    const run = (command, value = null) => {
        const document = doc();

        if (!document) {
            return;
        }

        frameRef.current.contentWindow.focus();
        document.execCommand('styleWithCSS', false, true);
        document.execCommand(command, false, value);
        changed(true);
    };

    /** Make the selected text `step` pixels bigger or smaller than the text around it. */
    const resizeText = (step) => {
        const document = doc();
        const selection = document?.getSelection();

        if (!selection || selection.isCollapsed) {
            return;
        }

        // The browser marks the selection with a <font>, which is then swapped for a size in pixels.
        document.execCommand('styleWithCSS', false, false);
        document.execCommand('fontSize', false, '7');

        const resized = [...document.querySelectorAll('font[size="7"]')].map((font) => {
            const span = document.createElement('span');
            const size = parseFloat(document.defaultView.getComputedStyle(font.parentElement).fontSize) || 14;

            span.style.fontSize = `${Math.max(8, Math.round(size + step))}px`;
            span.append(...font.childNodes);
            font.replaceWith(span);

            return span;
        });

        if (resized.length > 0) {
            const range = document.createRange();

            range.setStartBefore(resized[0]);
            range.setEndAfter(resized.at(-1));
            selection.removeAllRanges();
            selection.addRange(range);
        }

        changed(true);
    };

    const addRow = () => {
        const row = cursorElement()?.closest('tr');

        if (!row) {
            return;
        }

        const copy = row.cloneNode(true);

        copy.querySelectorAll('td, th').forEach((cell) => {
            cell.textContent = '';
            cell.append(doc().createElement('br'));
        });
        row.after(copy);

        const range = doc().createRange();

        range.selectNodeContents(copy.cells[0] ?? copy);
        range.collapse(true);
        doc().getSelection().removeAllRanges();
        doc().getSelection().addRange(range);
        changed(true);
    };

    const removeRow = () => {
        const row = cursorElement()?.closest('tr');

        if (row && row.closest('table').rows.length > 1) {
            row.remove();
            changed(true);
        }
    };

    const scalePicture = (factor) => {
        const picture = pictureRef.current;

        if (!picture?.isConnected) {
            return;
        }

        picture.style.width = `${Math.max(24, Math.round(picture.getBoundingClientRect().width * factor))}px`;
        picture.style.height = 'auto';
        picture.removeAttribute('width');
        picture.removeAttribute('height');
        changed(true);
    };

    const removePicture = () => {
        pictureRef.current?.remove();
        choosePicture(null);
        changed(true);
    };

    /** Send a picture to the server, smaller when it is a big photo, and put it in the page or in place of the chosen one. */
    const placePicture = async (file) => {
        if (!file) {
            return;
        }

        setIsUploading(true);
        setError(null);

        try {
            const body = new FormData();

            body.append('image', await shrinkImage(file));

            const { data } = await axios.post(route('quotations.images.store'), body, { headers: { Accept: 'application/json' } });
            const document = doc();

            if (pictureAction.current === 'replace' && pictureRef.current?.isConnected) {
                pictureRef.current.src = data.url;
                pictureRef.current.removeAttribute('srcset');
            } else {
                const picture = document.createElement('img');
                const range = ensureCursor().getRangeAt(0);

                picture.src = data.url;
                picture.alt = '';
                picture.style.cssText = 'width: 280px; max-width: 100%; height: auto;';
                range.deleteContents();
                range.insertNode(picture);
                choosePicture(picture);
            }

            changed(true);
        } catch (failure) {
            setError(failure.response?.data?.errors?.image?.[0] ?? t('quotations.editor.pictureFailed'));
        } finally {
            setIsUploading(false);
        }
    };

    const pickPicture = (action) => {
        pictureAction.current = action;
        fileRef.current.click();
    };

    /** Set the page up for editing once the frame has loaded it. */
    const onLoad = () => {
        const document = doc();

        if (!document?.body) {
            return;
        }

        const style = document.createElement('style');

        style.setAttribute(EDITOR_ONLY, '');
        style.textContent = EDITOR_STYLE;
        document.head.append(style);

        if (fillsBlanks) {
            wrapBlanks(document);
        }

        // A blank is filled from the form beside the page, so the page treats it as one piece that cannot be typed into.
        document.querySelectorAll('[data-qf]').forEach((blank) => blank.setAttribute('contenteditable', 'false'));
        document.body.setAttribute('contenteditable', 'true');
        document.body.setAttribute('spellcheck', 'false');

        document.addEventListener('input', () => changed());
        document.addEventListener('selectionchange', syncMarks);
        document.addEventListener('click', (event) => {
            const blank = event.target.closest?.('[data-qf]');

            choosePicture(event.target.tagName === 'IMG' ? event.target : null);

            if (blank) {
                callbacks.current.onBlankClick?.(blank.getAttribute('data-qf'));
            }
        });
        document.addEventListener('keydown', (event) => {
            const key = event.key.toLowerCase();

            if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === 'z' || key === 'y')) {
                event.preventDefault();

                if (key === 'y' || event.shiftKey) {
                    redo();
                } else {
                    undo();
                }
            }
        });
        // Pasting brings plain text, in the page's own style, or a copied picture; never somebody else's HTML.
        document.addEventListener('paste', (event) => {
            const picture = [...(event.clipboardData?.files ?? [])].find((file) => file.type.startsWith('image/'));
            const text = event.clipboardData?.getData('text/plain') ?? '';

            event.preventDefault();

            if (picture) {
                pictureAction.current = 'insert';
                placePicture(picture);
            } else if (text) {
                document.execCommand('insertText', false, text);
            }
        });
        // A file dropped on a frame would otherwise open in it, in place of the quotation.
        document.addEventListener('dragover', (event) => {
            if (event.dataTransfer?.types?.includes('Files')) {
                event.preventDefault();
            }
        });
        document.addEventListener('drop', (event) => {
            const files = [...(event.dataTransfer?.files ?? [])];

            if (files.length > 0) {
                event.preventDefault();
                pictureAction.current = 'insert';
                placePicture(files.find((file) => file.type.startsWith('image/')));
            }
        });

        history.current = { stack: [document.body.innerHTML], index: 0, timer: null };
        pictureRef.current = null;
        setHasPicture(false);
        syncMarks();
        callbacks.current.onBlanksChange?.(readBlanks(document));
        callbacks.current.onReady?.();
    };

    useImperativeHandle(ref, () => ({
        getHtml: () => (doc() ? serializeHtml(doc()) : ''),
        fillBlank: (key, value) => {
            if (doc()) {
                fillBlank(doc(), key, value);
                changed();
            }
        },
        markBlank: (key) => {
            const blanks = [...(doc()?.querySelectorAll('[data-qf]') ?? [])];

            blanks.forEach((blank) => blank.toggleAttribute(`${EDITOR_ONLY}-active`, blank.getAttribute('data-qf') === key));
            blanks.find((blank) => blank.getAttribute('data-qf') === key)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        },
        insertText: (text) => {
            if (doc()) {
                ensureCursor();
                doc().execCommand('insertText', false, text);
            }
        },
        load: (nextHtml) => setPage((current) => ({ source: frameHtml(nextHtml), version: current.version + 1 })),
    }));

    return (
        <div className={cn('flex min-h-0 flex-col overflow-hidden rounded-2xl bg-card shadow-(--card-shadow) ring-1 ring-slate-200 dark:ring-border', className)}>
            <div role="toolbar" aria-label={t('quotations.editor.toolbar')} className="flex flex-wrap items-center gap-0.5 border-b border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-border dark:bg-muted/30">
                <Tool label={t('quotations.editor.undo')} icon={Undo2Icon} onClick={undo} disabled={!marks.canUndo} />
                <Tool label={t('quotations.editor.redo')} icon={Redo2Icon} onClick={redo} disabled={!marks.canRedo} />
                <Divider />
                <Tool label={t('quotations.editor.bold')} icon={BoldIcon} onClick={() => run('bold')} pressed={marks.bold} />
                <Tool label={t('quotations.editor.italic')} icon={ItalicIcon} onClick={() => run('italic')} pressed={marks.italic} />
                <Tool label={t('quotations.editor.underline')} icon={UnderlineIcon} onClick={() => run('underline')} pressed={marks.underline} />
                <Divider />
                <Tool label={t('quotations.editor.smaller')} icon={AArrowDownIcon} onClick={() => resizeText(-2)} />
                <Tool label={t('quotations.editor.bigger')} icon={AArrowUpIcon} onClick={() => resizeText(2)} />
                <DropdownMenu>
                    <DropdownMenuTrigger
                        render={
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={t('quotations.editor.colour')}
                                title={t('quotations.editor.colour')}
                                onMouseDown={(event) => event.preventDefault()}
                                className="text-slate-700 dark:text-foreground"
                            />
                        }
                    >
                        <BaselineIcon />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-auto min-w-0">
                        <DropdownMenuGroup className="grid grid-cols-4 gap-1 p-1">
                            {TEXT_COLOURS.map((colour) => (
                                <DropdownMenuItem key={colour} aria-label={colour} onClick={() => run('foreColor', colour)} className="size-8 justify-center p-0">
                                    <span aria-hidden="true" className="size-5 rounded-full ring-1 ring-black/10" style={{ backgroundColor: colour }} />
                                </DropdownMenuItem>
                            ))}
                        </DropdownMenuGroup>
                    </DropdownMenuContent>
                </DropdownMenu>
                <Divider />
                <Tool label={t('quotations.editor.alignStart')} icon={AlignLeftIcon} onClick={() => run('justifyLeft')} />
                <Tool label={t('quotations.editor.alignCenter')} icon={AlignCenterIcon} onClick={() => run('justifyCenter')} />
                <Tool label={t('quotations.editor.alignEnd')} icon={AlignRightIcon} onClick={() => run('justifyRight')} />
                <Divider />
                <Tool label={t('quotations.editor.bullets')} icon={ListIcon} onClick={() => run('insertUnorderedList')} />
                <Tool label={t('quotations.editor.numbers')} icon={ListOrderedIcon} onClick={() => run('insertOrderedList')} />
                <Divider />
                <Tool label={t('quotations.editor.addPicture')} icon={isUploading ? Spinner : ImagePlusIcon} onClick={() => pickPicture('insert')} disabled={isUploading}>
                    {t('quotations.editor.picture')}
                </Tool>

                {marks.inTable && (
                    <>
                        <Divider />
                        <Tool label={t('quotations.editor.addRow')} icon={BetweenHorizontalEndIcon} onClick={addRow}>
                            {t('quotations.editor.addRow')}
                        </Tool>
                        <Tool label={t('quotations.editor.removeRow')} icon={Trash2Icon} onClick={removeRow}>
                            {t('quotations.editor.removeRow')}
                        </Tool>
                    </>
                )}
            </div>

            {hasPicture && (
                <div className="flex flex-wrap items-center gap-1 border-b border-blue-100 bg-blue-50 px-2.5 py-1.5 text-sm dark:border-border dark:bg-muted/50">
                    <span className="me-1 px-1 font-semibold text-brand-royal dark:text-foreground">{t('quotations.editor.pictureChosen')}</span>
                    <Tool label={t('quotations.editor.replacePicture')} icon={ImageUpIcon} onClick={() => pickPicture('replace')} disabled={isUploading}>
                        {t('quotations.editor.replacePicture')}
                    </Tool>
                    <Tool label={t('quotations.editor.pictureSmaller')} icon={ZoomOutIcon} onClick={() => scalePicture(0.9)}>
                        {t('quotations.editor.pictureSmaller')}
                    </Tool>
                    <Tool label={t('quotations.editor.pictureBigger')} icon={ZoomInIcon} onClick={() => scalePicture(1.1)}>
                        {t('quotations.editor.pictureBigger')}
                    </Tool>
                    <Tool label={t('quotations.editor.removePicture')} icon={Trash2Icon} onClick={removePicture}>
                        {t('quotations.editor.removePicture')}
                    </Tool>
                </div>
            )}

            {error && (
                <p role="alert" className="border-b border-destructive/20 bg-destructive/5 px-4 py-2 text-sm font-medium text-destructive">
                    {error}
                </p>
            )}

            <div ref={paperRef} className="min-h-0 flex-1 overflow-x-auto overflow-y-hidden bg-slate-100 p-4 dark:bg-muted/40">
                <div dir="ltr" className="relative mx-auto overflow-hidden bg-white shadow-(--card-shadow) ring-1 ring-slate-200" style={{ width: PAGE_WIDTH * zoom, height }}>
                    <iframe
                        key={page.version}
                        ref={frameRef}
                        title={t('quotations.editor.page')}
                        sandbox={FRAME_SANDBOX}
                        srcDoc={page.source}
                        onLoad={onLoad}
                        className="absolute top-0 left-0 origin-top-left border-0 bg-white"
                        style={{ width: PAGE_WIDTH, height: height / zoom, transform: `scale(${zoom})` }}
                    />
                </div>
            </div>

            <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => {
                    placePicture(event.target.files?.[0]);
                    event.target.value = '';
                }}
            />
        </div>
    );
});

export default DocumentEditor;
