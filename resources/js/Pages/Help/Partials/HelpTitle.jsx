import DrawnUnderline from '@/Components/DrawnUnderline';
import { cn } from '@/lib/utils';

/**
 * A heading of the help page as on estatecamp.com: its last words, the
 * `accent`, in the serif italic, with the gold pen stroke under them when `isUnderlined`.
 * Arabic has no italic, so there the words only take the colour.
 */
export default function HelpTitle({ id, title, accent, isUnderlined = false, className }) {
    return (
        <h2 id={id} className={cn('font-display text-[1.375rem] leading-snug font-extrabold tracking-[-0.025em] text-heading', className)}>
            {title}{' '}
            {accent && (
                <span className="relative ms-[0.06em] inline-block font-serif text-[1.14em] leading-none font-normal tracking-normal whitespace-nowrap text-brand-blue italic rtl:font-display rtl:text-[1em] rtl:font-extrabold rtl:not-italic dark:text-brand-cyan">
                    {accent}
                    {isUnderlined && <DrawnUnderline delay={300} className="-bottom-[0.2em] left-[2%] h-[0.26em] w-[96%] rtl:-bottom-[0.42em]" />}
                </span>
            )}
        </h2>
    );
}
