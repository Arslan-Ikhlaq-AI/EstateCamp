import { BrandMark, BrandWordmark } from '@/Components/BrandLogo';
import DrawnUnderline from '@/Components/DrawnUnderline';

/**
 * Heading for the auth forms: the EstateCamp lockup above a title whose last
 * word is set in the website's serif italic, in royal blue over a gold
 * underline that draws itself in.
 */
export default function AuthHeader({ title, highlight, description }) {
    return (
        <div className="flex flex-col gap-8">
            <div className="group/brand flex w-fit items-center gap-3 motion-safe:animate-word-in max-lg:hidden">
                <BrandMark intro className="size-14" />
                <BrandWordmark tagline className="text-[2rem] text-brand-navy" />
            </div>

            <div className="flex flex-col gap-2.5">
                <h1 className="text-[2rem] leading-tight font-extrabold tracking-[-0.03em] text-brand-navy motion-safe:animate-word-in" style={{ animationDelay: '100ms' }}>
                    {title}{' '}
                    <span className="relative inline-block font-serif text-[1.12em] font-normal tracking-normal text-brand-royal italic">
                        {highlight}
                        <DrawnUnderline delay={700} className="-bottom-[0.12em] left-[2%] h-[0.28em] w-[96%]" />
                    </span>
                </h1>
                <p className="text-sm leading-relaxed text-muted-foreground motion-safe:animate-word-in" style={{ animationDelay: '200ms' }}>
                    {description}
                </p>
            </div>
        </div>
    );
}
