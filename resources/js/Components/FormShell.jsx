import PageHeader from '@/Components/PageHeader';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useTranslation } from '@/hooks/use-translation';
import { Link } from '@inertiajs/react';

/** A form's Cancel and Save as pills in the website's royal blue; Save lifts on hover. */
export const CANCEL_PILL =
    'h-10 rounded-full border-slate-200 px-5 font-semibold text-slate-700 hover:border-brand-blue/30 hover:bg-blue-50 hover:text-brand-royal dark:border-input dark:text-foreground';
export const SAVE_PILL =
    'h-10 rounded-full px-6 font-semibold shadow-lg shadow-brand-royal/25 hover:-translate-y-px hover:shadow-xl hover:shadow-brand-royal/30 motion-reduce:hover:translate-y-0';

/**
 * The bar of form buttons that stays pinned to the bottom of the screen while
 * a long form scrolls, and settles at the bottom of the page. Its form
 * should grow to fill the page (`flex-1`) so a short form's bar sits low too.
 */
export function FormActions({ children }) {
    return (
        <div data-slot="form-actions" className="sticky bottom-0 z-10 -mx-4 mt-auto -mb-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200/80 bg-white/90 px-4 py-4 shadow-[0_-10px_30px_-20px_rgb(11_26_92/0.35)] backdrop-blur-md dark:border-border dark:bg-background/90 md:-mx-8 md:-mb-8 md:px-8 xl:-mx-10 xl:-mb-10 xl:px-10">
            {children}
        </div>
    );
}

/**
 * Cancel and Save, with a spinner while the form is sending.
 */
export function FormButtons({ cancelHref, submitLabel, processing }) {
    const { t } = useTranslation();

    return (
        <>
            <Button variant="outline" nativeButton={false} className={CANCEL_PILL} render={<Link href={cancelHref} />}>
                {t('leasing.common.cancel')}
            </Button>
            <Button type="submit" className={SAVE_PILL} disabled={processing}>
                {processing && <Spinner data-icon="inline-start" />}
                {submitLabel}
            </Button>
        </>
    );
}

/**
 * The frame of an add or edit page: the header with Cancel and Save, the
 * form sections, an optional side column (such as a summary), and the
 * buttons again in a bar pinned to the bottom of the screen.
 */
export default function FormShell({ breadcrumbs, title, description, cancelHref, submitLabel, processing, onSubmit, aside, children }) {
    const buttons = <FormButtons cancelHref={cancelHref} submitLabel={submitLabel} processing={processing} />;

    return (
        <form
            noValidate
            className="flex flex-1 flex-col gap-6"
            onSubmit={(event) => {
                event.preventDefault();
                onSubmit();
            }}
        >
            <PageHeader breadcrumbs={breadcrumbs} title={title} description={description} actions={buttons} actionsClassName="max-sm:hidden" />

            <div className={aside ? 'grid items-start gap-6 xl:grid-cols-3' : 'flex max-w-4xl flex-col gap-6'}>
                <div className="flex min-w-0 flex-col gap-6 xl:col-span-2">{children}</div>
                {aside && <aside className="flex flex-col gap-4 xl:sticky xl:top-20 xl:max-h-[calc(100svh-6rem)] xl:overflow-y-auto xl:pb-1 [&>*]:shrink-0">{aside}</aside>}
            </div>

            <FormActions>{buttons}</FormActions>
        </form>
    );
}
