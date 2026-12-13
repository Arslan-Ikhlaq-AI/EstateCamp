import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';

const BRAND_NAME = 'EstateCamp';

/**
 * The EstateCamp mark, as on the website: a house whose walls form the E,
 * with a sweeping C in front, in blues from royal to cyan, and a gold
 * window. It is drawn for light surfaces. Inside a `group/brand` element,
 * hovering tips it slightly; `intro` pops it in once on mount.
 */
export function BrandMark({ className, intro = false }) {
    return (
        <img
            src="/images/brand/estatecamp-ec-mark.webp"
            alt=""
            width="256"
            height="256"
            className={cn(
                'size-12 shrink-0 object-contain transition-transform duration-500 ease-out group-hover/brand:-rotate-3 group-hover/brand:scale-105',
                intro && 'motion-safe:animate-mark-pop',
                className,
            )}
        />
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
