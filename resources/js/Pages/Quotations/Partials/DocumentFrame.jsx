import { FRAME_SANDBOX, PAGE_HEIGHT, PAGE_WIDTH, frameHtml } from '@/lib/quotation-html';
import { cn } from '@/lib/utils';
import { useEffect, useMemo, useRef, useState } from 'react';

/**
 * How much smaller than life an A4-wide page is drawn to fit the element
 * `ref` points to, and the height the element leaves for it. `inset` is the
 * element's padding on each side.
 *
 * @return {{ zoom: number, height: number }}
 */
export function useFit(ref, { inset = 0, minZoom = 0.15 } = {}) {
    const [fit, setFit] = useState({ zoom: 1, height: PAGE_HEIGHT });

    useEffect(() => {
        const element = ref.current;

        if (!element) {
            return undefined;
        }

        const measure = () => {
            const zoom = Math.max(minZoom, Math.min(1, (element.clientWidth - inset * 2) / PAGE_WIDTH));
            const height = Math.max(0, element.clientHeight - inset * 2);

            setFit((current) => (current.zoom === zoom && current.height === height ? current : { zoom, height }));
        };
        const observer = new ResizeObserver(measure);

        measure();
        observer.observe(element);

        return () => observer.disconnect();
    }, [ref, inset, minZoom]);

    return fit;
}

/**
 * A quotation or a template shown as it is, to read: an A4-wide page
 * scaled down to the space it is given, scrolling inside it. The page sits
 * in a frame where nothing in it can run. `thumbnail` shows just the top
 * of the page as a small still picture.
 */
export default function DocumentFrame({ html, title, thumbnail = false, className }) {
    const boxRef = useRef(null);
    const inset = thumbnail ? 0 : 16;
    const { zoom, height } = useFit(boxRef, { inset });
    const source = useMemo(() => frameHtml(html, { readOnly: true }), [html]);

    return (
        <div ref={boxRef} className={cn('overflow-hidden', thumbnail ? 'bg-white' : 'bg-slate-100 p-4 dark:bg-muted/40', className)}>
            <div dir="ltr" className={cn('relative mx-auto overflow-hidden bg-white', !thumbnail && 'shadow-(--card-shadow) ring-1 ring-slate-200')} style={{ width: PAGE_WIDTH * zoom, height }}>
                <iframe
                    title={title}
                    sandbox={FRAME_SANDBOX}
                    srcDoc={source}
                    tabIndex={thumbnail ? -1 : undefined}
                    aria-hidden={thumbnail || undefined}
                    scrolling={thumbnail ? 'no' : undefined}
                    className={cn('absolute top-0 left-0 origin-top-left border-0 bg-white', thumbnail && 'pointer-events-none')}
                    style={{ width: PAGE_WIDTH, height: height / zoom, transform: `scale(${zoom})` }}
                />
            </div>
        </div>
    );
}
