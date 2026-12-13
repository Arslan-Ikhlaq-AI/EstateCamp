import FigureCard from '@/Components/FigureCard';
import { Link } from '@inertiajs/react';
import { ArrowUpRightIcon } from 'lucide-react';

/** The figure colours each tone maps to, as on the property list figures. */
const TONES = {
    primary: 'royal',
    gold: 'amber',
    warning: 'orange',
    success: 'emerald',
    danger: 'red',
    violet: 'violet',
};

/**
 * A headline figure with an icon, an optional meter, a line of detail and
 * an optional badge (such as a count that needs attention). `children`, such
 * as a breakdown chart, show under the meter. With `href` the whole tile
 * links to the page behind the figure. Drawn as a `FigureCard`, so every
 * page's figures share the property list's look.
 */
export default function StatCard({ icon, label, value, detail, meter, badge, href, tone = 'primary', children }) {
    const card = (
        <FigureCard
            icon={icon}
            tone={TONES[tone] ?? 'royal'}
            label={label}
            labelExtra={
                href && (
                    <ArrowUpRightIcon className="ms-auto size-4 shrink-0 text-brand-royal opacity-0 transition-opacity group-hover/stat:opacity-100 group-focus-visible/stat:opacity-100 rtl:-scale-x-100" />
                )
            }
            value={value}
            meter={meter}
            detail={detail}
            badge={badge}
            className="h-full"
        >
            {children}
        </FigureCard>
    );

    if (!href) {
        return card;
    }

    return (
        <Link href={href} className="group/stat block rounded-2xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            {card}
        </Link>
    );
}
