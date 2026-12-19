import { cn } from '@/lib/utils';

/** Solid tiles, as on the attention board and the figures above. */
const TONES = {
    emerald: 'bg-emerald-600 text-white shadow-emerald-600/30',
    orange: 'bg-orange-500 text-white shadow-orange-500/30',
};

/**
 * The small icon tile before a dashboard card's title.
 */
export default function TitleIcon({ icon: Icon, tone }) {
    return (
        <span aria-hidden="true" className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl shadow-md', TONES[tone])}>
            <Icon className="size-[1.125rem]" />
        </span>
    );
}
