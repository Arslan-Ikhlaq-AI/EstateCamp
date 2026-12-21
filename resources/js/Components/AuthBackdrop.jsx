import { cn } from '@/lib/utils';

/**
 * The surface behind the sign-in and sign-up forms, as on the dashboard:
 * cyan, periwinkle and sun light drifting slowly over the canvas, fading
 * out further down.
 */
export default function AuthBackdrop({ className }) {
    return (
        <div aria-hidden="true" className={cn('pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-canvas', className)}>
            <div className="absolute inset-x-0 top-0 h-[42rem] bg-linear-to-b from-[#e8f3ff] via-[#f1f6fe] to-canvas" />
            <div className="absolute -top-64 -start-48 size-[40rem] rounded-full bg-[radial-gradient(closest-side,rgb(28_181_224/0.22),transparent)] motion-safe:animate-glow-drift" />
            <div className="absolute -top-72 -end-56 size-[44rem] rounded-full bg-[radial-gradient(closest-side,rgb(99_102_241/0.16),transparent)] motion-safe:animate-glow-drift-slow" />
            <div className="absolute top-72 start-1/4 h-80 w-[44rem] rounded-full bg-[radial-gradient(closest-side,rgb(248_225_160/0.32),transparent)] motion-safe:animate-glow-drift-slow" />
        </div>
    );
}
