import { cn } from '@/lib/utils';

/**
 * The calm surface behind the sign-in and sign-up forms: white with a faint
 * wash of the website's sky at the top and a fine dot grid fading out. Nothing
 * moves.
 */
export default function AuthBackdrop({ className }) {
    return (
        <div aria-hidden="true" className={cn('pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-white', className)}>
            <div className="absolute inset-x-0 top-0 h-[28rem] bg-linear-to-b from-[#f1f6ff] to-white" />
            <div className="absolute -top-40 end-[-10rem] size-[34rem] rounded-full bg-[radial-gradient(closest-side,rgb(28_181_224/0.10),transparent)]" />
            <div className="absolute inset-x-0 top-0 h-[26rem] bg-[radial-gradient(rgb(30_64_175/0.09)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        </div>
    );
}
