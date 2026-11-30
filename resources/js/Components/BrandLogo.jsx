import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { useId } from 'react';

const BRAND_NAME = 'EstateCamp';

/**
 * The EstateCamp mark: an A-frame cabin at night on a deep navy tile with a
 * gold hairline. The cabin's white frame holds a warm lit glass front, its
 * roof runs back in cyan, and a gold moon sits over it, matching the cabins
 * in the sign-in scenes. Inside a `group/brand` element, hovering sweeps a
 * sheen across the tile, brightens the windows and tips the moon. `intro`
 * raises the cabin and pops the moon once on mount. public/favicon.svg and
 * public/images/brand draw the same mark.
 */
export function BrandMark({ className, intro = false }) {
    // Unique ids keep gradients working when the mark renders more than once.
    const id = useId().replace(/:/g, '');
    const url = (name) => `url(#${id}-${name})`;

    return (
        <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" className={cn('size-12 shrink-0 drop-shadow-[0_10px_16px_rgb(0_8_81/0.28)]', className)}>
            <defs>
                <linearGradient id={`${id}-tile`} x1="6" y1="0" x2="42" y2="48" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#10309F" />
                    <stop offset="0.5" stopColor="#000A5C" />
                    <stop offset="1" stopColor="#00032C" />
                </linearGradient>
                <radialGradient id={`${id}-halo`} cx="22" cy="36" r="20" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#1CB5E0" stopOpacity="0.5" />
                    <stop offset="1" stopColor="#1CB5E0" stopOpacity="0" />
                </radialGradient>
                <linearGradient id={`${id}-hairline`} x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#FFEAB0" />
                    <stop offset="0.5" stopColor="#D9A332" stopOpacity="0.35" />
                    <stop offset="1" stopColor="#FFEAB0" stopOpacity="0.85" />
                </linearGradient>
                <linearGradient id={`${id}-gloss`} x1="24" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#fff" stopOpacity="0.4" />
                    <stop offset="1" stopColor="#fff" stopOpacity="0" />
                </linearGradient>
                <linearGradient id={`${id}-roof`} x1="20" y1="11" x2="38" y2="36" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#56DCFF" />
                    <stop offset="0.55" stopColor="#1C8FE0" />
                    <stop offset="1" stopColor="#0B3AA8" />
                </linearGradient>
                <linearGradient id={`${id}-frame`} x1="0" y1="11" x2="0" y2="37" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#fff" />
                    <stop offset="1" stopColor="#DFF5FF" />
                </linearGradient>
                <linearGradient id={`${id}-glass`} x1="0" y1="18" x2="0" y2="37" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#FFEEB8" />
                    <stop offset="1" stopColor="#F5A915" />
                </linearGradient>
                <linearGradient id={`${id}-moon`} x1="33" y1="6" x2="41" y2="14" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#FFF4CC" />
                    <stop offset="1" stopColor="#F5B415" />
                </linearGradient>
                <clipPath id={`${id}-clip`}>
                    <rect width="48" height="48" rx="13" />
                </clipPath>
            </defs>

            <rect width="48" height="48" rx="13" fill={url('tile')} />
            <rect width="48" height="48" rx="13" fill={url('halo')} />
            <rect x="0.5" y="0.5" width="47" height="47" rx="12.5" stroke={url('gloss')} />
            <rect x="2.2" y="2.2" width="43.6" height="43.6" rx="11" stroke={url('hairline')} strokeWidth="0.7" />

            <circle cx="9.5" cy="10" r="0.7" fill="#fff" fillOpacity="0.8" />
            <circle cx="26.5" cy="6.5" r="0.55" fill="#fff" fillOpacity="0.65" />
            <circle cx="42" cy="20" r="0.5" fill="#fff" fillOpacity="0.5" />

            <g clipPath={url('clip')}>
                <path
                    d="M-8-4h10l-17 56h-10z"
                    fill="#fff"
                    fillOpacity="0.16"
                    className="group-hover/brand:translate-x-[78px] group-hover/brand:transition-[translate] group-hover/brand:duration-700 group-hover/brand:ease-out"
                />
            </g>

            <g className={cn('origin-bottom [transform-box:fill-box]', intro && 'motion-safe:animate-mark-rise')}>
                <ellipse cx="23" cy="37.2" rx="17" ry="2.2" fill="#1CB5E0" fillOpacity="0.35" />
                <path d="M18 11 30.5 13.2 40.5 34.2 29.5 37z" fill={url('roof')} />
                <path d="M18 11 30.5 13.2" stroke="#fff" strokeOpacity="0.75" strokeWidth="0.7" strokeLinecap="round" />
                <path d="M30.5 13.2 40.5 34.2" stroke="#9EEAFF" strokeOpacity="0.6" strokeWidth="0.6" />
                <path d="M18 11 29.5 37h-23z" fill={url('frame')} />
                <path d="M18 17.92 26.44 37H9.56z" fill={url('glass')} />
                <path d="M18 17.92 26.44 37H9.56z" fill="#FFF6D6" className="opacity-0 transition-opacity duration-500 group-hover/brand:opacity-45" />
                <path d="M18 17.9V37M13.1 29h9.8" stroke="#fff" strokeWidth="1.1" />
                <path d="M5.5 37h37" stroke="#fff" strokeOpacity="0.55" strokeWidth="1.1" strokeLinecap="round" />
            </g>

            <g className={cn('origin-center [transform-box:fill-box]', intro && 'motion-safe:animate-mark-pop')}>
                <path
                    d="M36.2 6.6a4 4 0 1 0 4.4 5.3 3.2 3.2 0 1 1-4.4-5.3z"
                    fill={url('moon')}
                    className="origin-center transition-[rotate] duration-700 [transform-box:fill-box] group-hover/brand:-rotate-20"
                />
            </g>
        </svg>
    );
}

/**
 * The brand name: "Estate" in the sans and the surrounding text colour,
 * "Camp" in the serif italic used for the accents on the sign-in pages. On
 * dark surfaces pass `onDark` for the gold "Camp". `tagline` adds the small
 * caps line underneath, sized from the name so the lockup scales as one.
 */
export function BrandWordmark({ className, tagline = false, onDark = false }) {
    return (
        <span className={cn('flex flex-col leading-none', className)}>
            <span className="font-display font-bold tracking-[-0.035em]">
                Estate
                <span className={cn('ms-[0.03em] font-serif text-[1.16em] font-normal tracking-[-0.005em] italic', onDark ? 'text-brand-sun' : 'text-brand-ink')}>
                    Camp
                </span>
            </span>
            {tagline && (
                <span className="mt-[0.3em] ps-[0.08em] font-display text-[0.34em] font-semibold tracking-[0.3em] uppercase opacity-60">Property &amp; Camps</span>
            )}
        </span>
    );
}

/**
 * The full lockup, linking home: the mark beside the name and tagline. Pass
 * `onDark` on navy surfaces and `tagline={false}` where space is tight.
 */
export default function BrandLogo({ className, intro = false, tagline = true, onDark = false }) {
    return (
        <Link
            href="/"
            aria-label={`${BRAND_NAME} home`}
            className={cn('group/brand flex w-fit items-center gap-3.5 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50', className)}
        >
            <BrandMark intro={intro} />
            <BrandWordmark tagline={tagline} onDark={onDark} className="text-[1.75rem]" />
        </Link>
    );
}
