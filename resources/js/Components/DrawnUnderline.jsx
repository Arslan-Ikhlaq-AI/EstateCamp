import { cn } from '@/lib/utils';
import { useId } from 'react';

/**
 * A hand-drawn gold underline, as under the website's headlines: a stroke
 * and a fainter one under it, drawing themselves in from `delay` ms. Place
 * it with `className` under a relative parent.
 */
export default function DrawnUnderline({ delay = 0, className }) {
    const gradientId = `underline-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

    return (
        <svg aria-hidden="true" viewBox="0 0 300 20" preserveAspectRatio="none" fill="none" className={cn('pointer-events-none absolute overflow-visible', className)}>
            <path
                d="M3 15C70 6 160 3 297 9"
                pathLength="1"
                stroke={`url(#${gradientId})`}
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray="1"
                className="motion-safe:animate-draw"
                style={{ animationDelay: `${delay}ms` }}
            />
            <path
                d="M40 18C110 12 190 11 262 14"
                pathLength="1"
                stroke={`url(#${gradientId})`}
                strokeOpacity="0.45"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeDasharray="1"
                className="motion-safe:animate-draw"
                style={{ animationDelay: `${delay + 500}ms` }}
            />
            <defs>
                <linearGradient id={gradientId} x1="0" x2="300" y1="0" y2="0" gradientUnits="userSpaceOnUse">
                    <stop stopColor="#f5b415" />
                    <stop offset="1" stopColor="#f8c94a" />
                </linearGradient>
            </defs>
        </svg>
    );
}
