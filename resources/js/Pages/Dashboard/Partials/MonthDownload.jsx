import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { useStoredState } from '@/hooks/use-stored-state';
import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { downloadBlob } from '@/lib/download';
import { cn } from '@/lib/utils';
import { usePage } from '@inertiajs/react';
import axios from 'axios';
import { DownloadIcon, FolderDownIcon } from 'lucide-react';
import { useState } from 'react';

/**
 * Gets everything recorded in `month` (`2026-12`) as one zip, in the
 * language on screen: `download` answers whether it worked.
 */
function useMonthDownload(month) {
    const { locale } = useTranslation();
    const { company } = usePage().props;
    const [isBusy, setIsBusy] = useState(false);
    const [hasFailed, setHasFailed] = useState(false);
    const monthName = new Intl.DateTimeFormat(LOCALES[locale].intl, { month: 'long', year: 'numeric', numberingSystem: 'latn' }).format(new Date(`${month}-01T00:00:00`));

    const download = async () => {
        setIsBusy(true);
        setHasFailed(false);

        try {
            const { data } = await axios.get(route('month-download', { month, lang: locale }), { responseType: 'blob' });

            downloadBlob(`${company.name} - ${monthName}.zip`, data);

            return true;
        } catch {
            setHasFailed(true);

            return false;
        } finally {
            setIsBusy(false);
        }
    };

    return { monthName, isBusy, hasFailed, download };
}

/** Downloads the month so far at any time, from the top of the dashboard. */
export function MonthDownloadButton({ month }) {
    const { t } = useTranslation();
    const { monthName, isBusy, hasFailed, download } = useMonthDownload(month);

    return (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Button variant="soft" size="sm" disabled={isBusy} onClick={download}>
                {isBusy ? <Spinner data-icon="inline-start" /> : <DownloadIcon data-icon="inline-start" />}
                {isBusy ? t('dashboard.monthDownload.busy') : t('dashboard.monthDownload.button', { month: monthName })}
            </Button>
            <p role="status" className={hasFailed ? 'text-[0.8125rem] font-medium text-destructive' : 'text-[0.8125rem] text-muted-foreground'}>
                {isBusy && t('dashboard.monthDownload.wait')}
                {hasFailed && t('dashboard.monthDownload.failed')}
            </p>
        </div>
    );
}

/**
 * Asks at the end of a month whether to download all its data. "Not now"
 * puts it off until tomorrow in this browser; the server stops offering the
 * month once it has been downloaded.
 */
export function MonthDownloadPrompt({ month, isLastDay }) {
    const { t } = useTranslation();
    const { auth } = usePage().props;
    const { monthName, isBusy, hasFailed, download } = useMonthDownload(month);
    const [putOff, setPutOff] = useStoredState('estatecamp.monthDownload.putOff', null);
    const [isDone, setIsDone] = useState(false);
    const today = `${auth.user.id}:${month}:${new Date().toDateString()}`;

    const start = async () => {
        if (await download()) {
            setIsDone(true);
        }
    };

    return (
        <Dialog open={!isDone && putOff !== today} onOpenChange={(isOpen) => !isOpen && setPutOff(today)}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <span aria-hidden="true" className="mb-1 flex size-11 items-center justify-center rounded-xl bg-brand-royal text-white dark:bg-brand-cyan dark:text-brand-navy">
                        <FolderDownIcon className="size-5.5" />
                    </span>
                    <DialogTitle>{t(isLastDay ? 'dashboard.monthDownload.titleLastDay' : 'dashboard.monthDownload.title', { month: monthName })}</DialogTitle>
                    <DialogDescription>{t('dashboard.monthDownload.description')}</DialogDescription>
                </DialogHeader>
                <p role="status" className={cn('empty:hidden', hasFailed ? 'font-medium text-destructive' : 'text-muted-foreground')}>
                    {isBusy && t('dashboard.monthDownload.wait')}
                    {hasFailed && t('dashboard.monthDownload.failed')}
                </p>
                <DialogFooter>
                    <Button variant="outline" onClick={() => setPutOff(today)}>
                        {t('dashboard.monthDownload.later')}
                    </Button>
                    <Button disabled={isBusy} onClick={start}>
                        {isBusy ? <Spinner data-icon="inline-start" /> : <DownloadIcon data-icon="inline-start" />}
                        {t(isBusy ? 'dashboard.monthDownload.busy' : 'dashboard.monthDownload.download')}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
