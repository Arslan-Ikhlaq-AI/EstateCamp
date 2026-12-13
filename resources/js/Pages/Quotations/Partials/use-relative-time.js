import { LOCALES, useTranslation } from '@/hooks/use-translation';

/**
 * How long ago a moment was, in words ("12 minutes ago", "yesterday"),
 * falling back to the date once it is more than a week old.
 *
 * @return {(isoMoment: string) => string}
 */
export function useRelativeTime() {
    const { locale, formatDate } = useTranslation();
    const relative = new Intl.RelativeTimeFormat(LOCALES[locale].intl, { numeric: 'auto', numberingSystem: 'latn' });

    return (isoMoment) => {
        const minutes = Math.round((new Date(isoMoment) - new Date()) / 60_000);

        if (minutes > -60) {
            return relative.format(Math.min(minutes, 0), 'minute');
        }

        if (minutes > -1440) {
            return relative.format(Math.round(minutes / 60), 'hour');
        }

        const days = Math.round(minutes / 1440);

        return days > -7 ? relative.format(days, 'day') : formatDate(isoMoment.slice(0, 10));
    };
}

/**
 * Whole days from today to `day` (YYYY-MM-DD): negative once it has passed.
 */
export function daysUntil(day) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return Math.round((new Date(`${day}T00:00:00`) - today) / 86_400_000);
}
