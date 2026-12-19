import PropertyFilter from '@/Components/PropertyFilter';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import axios from 'axios';
import { RotateCcwIcon } from 'lucide-react';
import { createContext, useContext, useRef, useState } from 'react';
import DateRangeFilter from './DateRangeFilter';

const PageFilters = createContext(null);

/**
 * What is chosen at the top of the page, which every chart under it starts
 * from: the `period`, the `property` (an id as a string, '' for all of
 * them) and the kind of property (`type`), with the `properties` to choose from.
 */
export function PageFiltersProvider({ period, property, type, properties, children }) {
    return <PageFilters.Provider value={{ period, property, type, properties }}>{children}</PageFilters.Provider>;
}

/**
 * A chart's own dates and property. It shows what the page shows (`shared`,
 * its figures for the page's dates) until it is given its own: its figures
 * for other dates are read again alone, as `section` of the analyze.chart
 * route, while another property is already among the figures. Choosing dates
 * at the top of the page brings every chart back to the page's dates, and
 * choosing a property there back to its property.
 *
 * Returns the figures to show (`data`), the property's id ('' for all), and
 * the two filters to place on the card.
 */
export function useChartFilters(section, shared) {
    const { t } = useTranslation();
    const page = useContext(PageFilters);
    const [own, setOwn] = useState({ data: null, property: null });
    const [status, setStatus] = useState('idle');
    const request = useRef(0);

    const pageKey = [page.period.from, page.period.to, page.type].join('|');
    const [seen, setSeen] = useState({ pageKey, property: page.property });

    if (seen.pageKey !== pageKey || seen.property !== page.property) {
        const isSameType = seen.pageKey.split('|')[2] === pageKey.split('|')[2];

        setSeen({ pageKey, property: page.property });
        setOwn((current) => ({
            data: seen.pageKey === pageKey ? current.data : null,
            property: seen.property === page.property && isSameType ? current.property : null,
        }));
        setStatus('idle');

        if (seen.pageKey !== pageKey) {
            request.current += 1;
        }
    }

    const data = own.data ?? shared;
    const property = own.property ?? page.property;
    const isLoading = status === 'loading';

    const changePeriod = async (value) => {
        const number = ++request.current;

        if (value === (page.period.value || page.period.default)) {
            setOwn((current) => ({ ...current, data: null }));
            setStatus('idle');

            return;
        }

        setStatus('loading');

        try {
            const { data } = await axios.get(route('analyze.chart', { section, period: value, ...(page.type && { type: page.type }) }));

            if (number === request.current) {
                setOwn((current) => ({ ...current, data }));
                setStatus('idle');
            }
        } catch {
            if (number === request.current) {
                setStatus('failed');
            }
        }
    };

    const reset = () => {
        request.current += 1;
        setOwn({ data: null, property: null });
        setStatus('idle');
    };

    const filters = (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
            <DateRangeFilter small period={data.period} isOwn={own.data !== null} onChange={changePeriod} />
            <PropertyFilter
                small
                properties={page.properties}
                chosen={property}
                isMarked={own.property !== null}
                onChange={(value) => setOwn((current) => ({ ...current, property: value === page.property ? null : value }))}
            />
            {(own.data !== null || own.property !== null) && (
                <Button variant="ghost" size="sm" title={t('analyze.filters.resetHint')} onClick={reset} className="rounded-lg px-2 text-[0.8125rem]">
                    <RotateCcwIcon data-icon="inline-start" />
                    {t('analyze.filters.reset')}
                </Button>
            )}
            {isLoading && <Spinner className="text-brand-royal dark:text-brand-cyan" />}
            {status === 'failed' && (
                <p role="alert" className="text-[0.8125rem] font-medium text-destructive">
                    {t('analyze.filters.failed')}
                </p>
            )}
        </div>
    );

    return { data, property, filters, isLoading };
}

/** The filters in a line of their own under a card's header. */
export function FilterStrip({ className, children }) {
    return <div className={cn('border-b bg-slate-50/60 px-(--card-spacing) py-2.5 dark:bg-white/[0.02]', className)}>{children}</div>;
}

/** Dims what is being read again. */
export const loadingClass = (isLoading) => cn('transition-opacity duration-200', isLoading && 'opacity-50');
