import DrawnUnderline from '@/Components/DrawnUnderline';
import { LockKeyholeIcon } from 'lucide-react';

/**
 * The top of an auth form's card, washed in blue like the dashboard's cards:
 * the page's icon on a tile, and a title whose last word is set in the
 * website's serif italic over a gold underline that draws itself in. It runs
 * to the edges of the card AuthLayout puts around the form.
 */
export default function AuthHeader({ icon: Icon = LockKeyholeIcon, title, highlight, description }) {
    return (
        <header className="-mx-(--auth-card-spacing) -mt-(--auth-card-spacing) flex flex-col gap-5 rounded-t-3xl border-b border-slate-200/70 bg-linear-to-br from-blue-100/80 via-blue-50/70 to-white px-(--auth-card-spacing) pt-7 pb-6 rtl:bg-linear-to-bl">
            <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-2xl bg-linear-to-br from-brand-cyan to-brand-royal text-white shadow-lg shadow-brand-royal/30 motion-safe:animate-mark-pop">
                <Icon className="size-[1.375rem]" />
            </span>

            <div className="flex flex-col gap-2">
                <h1 className="text-[1.9rem] leading-tight font-extrabold tracking-[-0.03em] text-heading">
                    {title}{' '}
                    <span className="relative inline-block font-serif text-[1.12em] font-normal tracking-normal text-brand-royal italic">
                        {highlight}
                        <DrawnUnderline delay={600} className="-bottom-[0.12em] left-[2%] h-[0.28em] w-[96%]" />
                    </span>
                </h1>
                <p className="text-sm leading-relaxed text-pretty text-slate-600">{description}</p>
            </div>
        </header>
    );
}
