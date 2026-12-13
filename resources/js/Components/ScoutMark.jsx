import { cn } from '@/lib/utils';
import { useId } from 'react';

/**
 * Scout's mark, the AI assistant's face: a gold north star with a small
 * companion star on the night navy of the EstateCamp sky. Size it with
 * `className` (it defaults to a 36px tile); the star scales with the tile.
 */
export default function ScoutMark({ className }) {
    // React 18's ids carry colons, which an SVG url() reference cannot hold.
    const gradientId = `scout-star-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

    return (
        <span
            aria-hidden="true"
            className={cn(
                'relative isolate inline-flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-linear-to-br from-[#0b4f8a] via-brand-navy to-brand-navy shadow-md shadow-brand-navy/25 inset-ring inset-ring-white/15 rtl:bg-linear-to-bl',
                className,
            )}
        >
            <span className="absolute -end-1/3 -top-1/3 -z-10 size-full rounded-full bg-brand-cyan/45 blur-md" />
            <svg viewBox="0 0 24 24" className="size-[64%]">
                <defs>
                    <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0" stopColor="#fff6d8" />
                        <stop offset="1" stopColor="#f5b415" />
                    </linearGradient>
                </defs>
                <path d="M11 3.5Q11.65 12.35 20.5 13Q11.65 13.65 11 22.5Q10.35 13.65 1.5 13Q10.35 12.35 11 3.5Z" fill={`url(#${gradientId})`} />
                <path d="M19 1.5Q19.25 4.25 22 4.5Q19.25 4.75 19 7.5Q18.75 4.75 16 4.5Q18.75 4.25 19 1.5Z" fill="#ffffff" opacity="0.92" />
            </svg>
        </span>
    );
}
