import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field';
import { useTranslation } from '@/hooks/use-translation';
import { shrinkImage } from '@/lib/images';
import { FileTextIcon, ImagePlusIcon, XIcon } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';

/**
 * A chosen photo's small picture, or a file icon for a PDF, with a button to take it off.
 */
function ChosenFile({ file, onRemove }) {
    const { t } = useTranslation();
    const picture = useMemo(() => (file.type.startsWith('image/') ? URL.createObjectURL(file) : null), [file]);

    useEffect(() => () => picture && URL.revokeObjectURL(picture), [picture]);

    return (
        <li className="relative flex w-28 flex-col gap-1">
            <span className="flex h-20 items-center justify-center overflow-hidden rounded-xl bg-muted ring-1 ring-border">
                {picture ? <img src={picture} alt="" className="size-full object-cover" /> : <FileTextIcon className="size-7 text-muted-foreground" />}
            </span>
            <span dir="auto" className="truncate text-xs text-muted-foreground">
                {file.name}
            </span>
            <Button type="button" variant="outline" size="icon-xs" aria-label={t('help.form.removeFile', { name: file.name })} onClick={onRemove} className="absolute -end-1.5 -top-1.5 rounded-full bg-surface">
                <XIcon />
            </Button>
        </li>
    );
}

/**
 * The photos and PDFs sent with a support message, up to `max`. Photos are
 * made smaller before they are sent.
 */
export default function AttachFiles({ files, onChange, max, errors }) {
    const { t } = useTranslation();
    const input = useRef(null);
    const error = errors.files ?? Object.entries(errors).find(([key]) => key.startsWith('files.'))?.[1];

    const add = async (event) => {
        const chosen = [...event.target.files];
        event.target.value = '';
        onChange([...files, ...(await Promise.all(chosen.map(shrinkImage)))].slice(0, max));
    };

    return (
        <div className="flex flex-col items-start gap-3">
            {files.length > 0 && (
                <ul className="flex flex-wrap gap-3">
                    {files.map((file, index) => (
                        <ChosenFile key={`${file.name}-${index}`} file={file} onRemove={() => onChange(files.filter((other) => other !== file))} />
                    ))}
                </ul>
            )}
            <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" onChange={add} className="sr-only" tabIndex={-1} aria-hidden="true" />
            {files.length < max && (
                <Button type="button" variant="outline" onClick={() => input.current.click()}>
                    <ImagePlusIcon data-icon="inline-start" />
                    {t('help.form.addPhoto')}
                </Button>
            )}
            <FieldError>{error}</FieldError>
        </div>
    );
}
