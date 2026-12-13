import DrawnUnderline from '@/Components/DrawnUnderline';
import { cn } from '@/lib/utils';
import { BedDoubleIcon, FileSignatureIcon, LanguagesIcon } from 'lucide-react';

const FEATURES = [
    { icon: BedDoubleIcon, title: 'Rooms & occupancy', text: 'Every block and floor' },
    { icon: FileSignatureIcon, title: 'Contracts & cheques', text: 'Tracked to the day' },
    { icon: LanguagesIcon, title: 'English & Arabic', text: 'Right to left built in' },
];

/**
 * The camp picture, shown clearly: a staff-housing camp on a sunny day with
 * the road running through it and ECScout's link above the roofs. Lifted,
 * it shows more road in front so the camp sits higher, clear of anything
 * laid over the bottom of the panel.
 */
export function ShowcasePicture({ className, isLifted = false }) {
    return (
        <div aria-hidden="true" className={cn('absolute inset-0 -z-10', className)}>
            {isLifted ? (
                <img src="/images/auth/camp-day.svg#lifted" alt="" className="size-full object-fill" />
            ) : (
                <img src="/images/auth/camp-day.svg" alt="" className="size-full object-cover object-bottom" />
            )}
            <div className="absolute inset-x-0 top-0 h-1/3 bg-linear-to-b from-white/40 to-transparent" />
        </div>
    );
}

/**
 * The picture beside the sign-in form on wide screens, edge to edge: the
 * headline and what EstateCamp keeps set straight onto the sky, the camp
 * left clear below.
 */
export default function AuthShowcase({ className }) {
    return (
        <section aria-label="EstateCamp" className={cn('relative isolate hidden flex-col overflow-hidden bg-[#a6d3f6] lg:flex', className)}>
            <ShowcasePicture className="[&>div]:hidden" />

            <div className="flex max-w-[54rem] flex-col px-10 pt-14 xl:px-16 xl:pt-20 [@media(max-height:46rem)]:pt-8">
                <p className="flex items-center gap-3 text-[0.6875rem] font-bold tracking-[0.24em] text-brand-royal uppercase motion-safe:animate-word-in">
                    <span aria-hidden="true" className="h-px w-8 bg-linear-to-r from-gold to-gold/0 rtl:bg-linear-to-l" />
                    Camps · Staff housing · Property
                </p>
                <h2
                    className="mt-5 font-display text-[2.6rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-balance text-brand-navy motion-safe:animate-word-in xl:text-[3.4rem] 2xl:text-[3.9rem]"
                    style={{ animationDelay: '100ms' }}
                >
                    Every camp, every room,{' '}
                    <span className="relative inline-block whitespace-nowrap">
                        <span className="font-serif font-normal tracking-normal text-brand-royal italic">in one calm view.</span>
                        <DrawnUnderline delay={700} className="-bottom-[0.1em] left-[3%] h-[0.22em] w-[94%]" />
                    </span>
                </h2>
                <p className="mt-5 max-w-lg text-base leading-relaxed font-medium text-pretty text-brand-navy/80 motion-safe:animate-word-in xl:text-[1.0625rem]" style={{ animationDelay: '200ms' }}>
                    Rooms, contracts, cheques, payments and your team in one place, with ECScout AI keeping an eye on every building.
                </p>

                <ul className="mt-9 grid max-w-3xl grid-cols-3 gap-6 motion-safe:animate-word-in [@media(max-height:50rem)]:hidden" style={{ animationDelay: '300ms' }}>
                    {FEATURES.map(({ icon: Icon, title, text }) => (
                        <li key={title} className="flex min-w-0 items-center gap-3">
                            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-gradient text-white shadow-lg ring-1 shadow-brand-royal/30 ring-white/40">
                                <Icon className="size-[1.125rem]" aria-hidden="true" />
                            </span>
                            <span className="min-w-0 leading-tight">
                                <span className="block text-sm font-bold text-brand-navy">{title}</span>
                                <span className="mt-0.5 block text-xs font-medium text-brand-navy/70">{text}</span>
                            </span>
                        </li>
                    ))}
                </ul>
            </div>
        </section>
    );
}
