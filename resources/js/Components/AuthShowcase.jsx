import BrandPanel, { CampPicture, PanelLogo } from '@/Components/BrandPanel';
import DrawnUnderline from '@/Components/DrawnUnderline';
import RadialGauge from '@/Components/RadialGauge';
import { cn } from '@/lib/utils';
import { BanknoteIcon, HandCoinsIcon } from 'lucide-react';

/** Rent by month for the small chart, received beside still due, as shares of its height. */
const MONTHS = [
    { label: 'Jul', received: 58, due: 22 },
    { label: 'Aug', received: 70, due: 16 },
    { label: 'Sep', received: 64, due: 30 },
    { label: 'Oct', received: 82, due: 18 },
    { label: 'Nov', received: 76, due: 26 },
    { label: 'Dec', received: 96, due: 12 },
];

/** A white card from the dashboard, floating over the picture. */
function FloatingCard({ delay, className, children }) {
    return (
        <div
            className={cn('absolute rounded-2xl bg-white p-4 text-foreground shadow-[0_24px_50px_-16px_rgb(3_12_60/0.6)] ring-1 ring-white/70 motion-safe:animate-word-in', className)}
            style={{ animationDelay: `${delay}ms` }}
        >
            {children}
        </div>
    );
}

/**
 * Three of the dashboard's cards with example figures, laid over the corners
 * of the picture. They are decoration, so screen readers skip them.
 */
function DashboardPeek() {
    return (
        <div aria-hidden="true" className="[@media(max-height:44rem)]:hidden">
            <FloatingCard delay={450} className="start-0 top-[4%] hidden items-center xl:flex gap-3.5 bg-linear-to-br from-blue-100 via-blue-50 to-white">
                <RadialGauge value={94} label="" size={58} thickness={7}>
                    <span className="font-display text-sm font-extrabold tracking-[-0.03em] text-heading">94%</span>
                </RadialGauge>
                <span className="flex flex-col">
                    <span className="font-display text-sm font-extrabold tracking-[-0.015em] text-brand-royal">Occupancy</span>
                    <span className="text-xs font-medium text-slate-600">1,128 of 1,200 rooms</span>
                </span>
            </FloatingCard>

            <FloatingCard delay={600} className="end-0 top-[9%] w-48 bg-linear-to-br from-emerald-100 via-emerald-50 to-white xl:w-52">
                <span className="flex items-center gap-2.5">
                    <span className="flex size-8 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-md shadow-emerald-600/35">
                        <HandCoinsIcon className="size-4" />
                    </span>
                    <span className="font-display text-sm font-extrabold tracking-[-0.015em] text-emerald-700">Received</span>
                </span>
                <span className="mt-2.5 block font-display text-[1.375rem] leading-none font-extrabold tracking-[-0.035em] text-heading tabular-nums">AED 684,300</span>
                <span className="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-emerald-200/60">
                    <span className="block h-full w-[88%] rounded-full bg-linear-to-r from-emerald-400 to-emerald-600" />
                </span>
            </FloatingCard>

            <FloatingCard delay={750} className="start-0 bottom-[3%] w-60 xl:w-64">
                <span className="flex items-center gap-2.5">
                    <span className="flex size-8 items-center justify-center rounded-lg bg-brand-royal text-white shadow-md shadow-brand-royal/35">
                        <BanknoteIcon className="size-4" />
                    </span>
                    <span className="flex flex-1 flex-col leading-tight">
                        <span className="font-display text-sm font-extrabold tracking-[-0.015em] text-heading">Rent by month</span>
                        <span className="text-xs text-slate-600">Example figures</span>
                    </span>
                </span>
                <span className="mt-3 flex h-20 items-end gap-2 border-b border-slate-200">
                    {MONTHS.map(({ label, received, due }) => (
                        <span key={label} className="flex h-full flex-1 items-end gap-0.5">
                            <span className="flex-1 rounded-t-[3px] bg-linear-to-t from-brand-royal to-brand-blue" style={{ height: `${received}%` }} />
                            <span className="flex-1 rounded-t-[3px] bg-[#eda100]" style={{ height: `${due}%` }} />
                        </span>
                    ))}
                </span>
                <span className="mt-1.5 flex gap-2 text-center text-[0.6875rem] font-medium text-slate-500">
                    {MONTHS.map(({ label }) => (
                        <span key={label} className="flex-1">
                            {label}
                        </span>
                    ))}
                </span>
            </FloatingCard>
        </div>
    );
}

/**
 * The panel beside the sign-in form on wide screens: the sidebar's royal
 * blue with the headline, and under it the camp in miniature with a few of
 * the dashboard's cards around it.
 */
export default function AuthShowcase({ className }) {
    return (
        <BrandPanel aria-label="EstateCamp" className={cn('hidden flex-col px-10 pt-9 pb-8 lg:flex xl:px-14 xl:pt-11', className)}>
            <PanelLogo className="motion-safe:animate-word-in" />

            <div className="mt-9 flex max-w-[44rem] flex-col [@media(max-height:50rem)]:mt-6">
                <h2
                    className="font-display text-[2.4rem] leading-[1.08] font-extrabold tracking-[-0.04em] text-balance motion-safe:animate-word-in xl:text-[3rem] 2xl:text-[3.5rem] [@media(max-height:50rem)]:text-[2.25rem]"
                    style={{ animationDelay: '100ms' }}
                >
                    Every camp, every room,{' '}
                    <span className="relative inline-block whitespace-nowrap">
                        <span className="font-serif font-normal tracking-normal text-brand-sun italic">in one calm view.</span>
                        <DrawnUnderline delay={700} className="-bottom-[0.1em] left-[3%] h-[0.22em] w-[94%]" />
                    </span>
                </h2>
                <p className="mt-5 max-w-lg text-base leading-relaxed font-medium text-pretty text-white/85 motion-safe:animate-word-in" style={{ animationDelay: '200ms' }}>
                    Rooms, contracts, cheques, payments and your team in one place, with ECScout AI keeping an eye on every building.
                </p>
            </div>

            <div className="relative mx-auto mt-6 min-h-0 w-full max-w-[60rem] flex-1">
                <CampPicture className="absolute -inset-x-6 top-[2%] h-full w-[calc(100%+3rem)] max-w-none object-bottom motion-safe:animate-fade" />
                <DashboardPeek />
            </div>
        </BrandPanel>
    );
}
