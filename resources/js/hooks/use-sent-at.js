import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { useMemo } from 'react';

/**
 * Words a moment from the server (an ISO string) as its date and time in the
 * user's own time zone and language, such as "15 Dec 2026, 2:05 PM".
 *
 * @return {(moment: string) => string}
 */
export function useSentAt() {
    const { locale } = useTranslation();

    return useMemo(() => {
        const format = new Intl.DateTimeFormat(LOCALES[locale].intl, { dateStyle: 'medium', timeStyle: 'short', numberingSystem: 'latn' });

        return (moment) => (moment ? format.format(new Date(moment)) : '');
    }, [locale]);
}
