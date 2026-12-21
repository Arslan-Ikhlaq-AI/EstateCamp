import { BrandMark, BrandWordmark } from '@/Components/BrandLogo';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';

/**
 * The lockup on the app's royal blue: the mark, which is drawn for light
 * surfaces, on a white tile beside the name in white and gold.
 */
export function PanelLogo({ className, tagline = true }) {
    return (
        <Link
            href="/"
            aria-label="EstateCamp home"
            className={cn('group/brand flex w-fit items-center gap-3 rounded-2xl text-white outline-none focus-visible:ring-3 focus-visible:ring-sidebar-ring', className)}
        >
            <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white shadow-lg ring-1 shadow-black/20 ring-white/60">
                <BrandMark className="size-10" />
            </span>
            <BrandWordmark onDark tagline={tagline} className="text-[1.625rem]" />
        </Link>
    );
}

/**
 * The camp in miniature at golden hour, on a clear background so it stands
 * on whatever is behind it. Size and place it with `className`.
 */
export function CampPicture({ className }) {
    return (
        <img
            src="/images/auth/camp-model.webp"
            srcSet="/images/auth/camp-model-900.webp 900w, /images/auth/camp-model.webp 1600w"
            sizes="(min-width: 1024px) 50vw, 60vw"
            width="1600"
            height="1381"
            alt=""
            decoding="async"
            className={cn('pointer-events-none object-contain drop-shadow-[0_40px_50px_rgb(3_12_60/0.45)] select-none', className)}
        />
    );
}

/**
 * The royal-blue surface of the app's sidebar, with its cyan and gold light,
 * for the panels beside the sign-in and sign-up forms.
 */
export default function BrandPanel({ as: Root = 'section', className, children, ...props }) {
    return (
        <Root className={cn('relative isolate overflow-hidden bg-sidebar bg-(image:--sidebar-image) text-white', className)} {...props}>
            <span
                aria-hidden="true"
                className="absolute inset-0 -z-10 bg-[radial-gradient(rgb(255_255_255/0.13)_1px,transparent_1px)] [background-size:24px_24px] [mask-image:radial-gradient(120%_70%_at_50%_0%,black,transparent_75%)]"
            />
            <span aria-hidden="true" className="absolute start-1/2 bottom-[-18%] -z-10 size-[46rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(28_181_224/0.38),transparent)] rtl:translate-x-1/2" />
            {children}
        </Root>
    );
}
