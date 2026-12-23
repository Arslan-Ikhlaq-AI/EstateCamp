import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useTranslation } from '@/hooks/use-translation';
import { downloadDocumentPdf } from '@/lib/document-pdf';
import { FileDownIcon } from 'lucide-react';
import { useRef, useState } from 'react';

/**
 * Downloading a printable document as a PDF: put `documentRef` around the
 * document and hand the rest to the button and the failure note below.
 */
export function useDocumentDownload({ title, fileName }) {
    const documentRef = useRef(null);
    const [isDownloading, setIsDownloading] = useState(false);
    const [hasFailed, setHasFailed] = useState(false);

    const download = async () => {
        setIsDownloading(true);
        setHasFailed(false);

        try {
            await downloadDocumentPdf(documentRef.current, { title, fileName });
        } catch {
            setHasFailed(true);
        } finally {
            setIsDownloading(false);
        }
    };

    return { documentRef, download, isDownloading, hasFailed };
}

export function DocumentDownloadButton({ download, isDownloading }) {
    const { t } = useTranslation();

    return (
        <Button variant="outline" onClick={download} disabled={isDownloading}>
            {isDownloading ? <Spinner data-icon="inline-start" /> : <FileDownIcon data-icon="inline-start" />}
            {isDownloading ? t('leasing.invoices.show.downloading') : t('leasing.invoices.show.download')}
        </Button>
    );
}

export function DocumentDownloadError({ hasFailed }) {
    const { t } = useTranslation();

    if (!hasFailed) {
        return null;
    }

    return (
        <p role="alert" className="max-w-4xl rounded-lg bg-destructive/[0.07] px-4 py-2.5 text-sm text-destructive ring-1 ring-destructive/20 print:hidden">
            {t('leasing.invoices.show.downloadFailed')}
        </p>
    );
}
