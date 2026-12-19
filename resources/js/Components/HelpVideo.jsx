import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { ClapperboardIcon } from 'lucide-react';
import { forwardRef } from 'react';

/**
 * A help video with its captions, always in the language of the app: the
 * English video on the English pages and the Arabic one on the Arabic
 * pages. `videos` are a guide's video files by language, and the ref is the
 * <video> itself, to jump to a step.
 */
const HelpVideo = forwardRef(function HelpVideo({ videos = {}, title, autoPlay = false, className }, ref) {
    const { t, locale } = useTranslation();
    const video = videos[locale];

    if (!video) {
        return (
            <div className={cn('flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-xl bg-muted p-6 text-center text-sm text-muted-foreground', className)}>
                <ClapperboardIcon className="size-8" />
                {t('help.video.missing')}
            </div>
        );
    }

    return (
        <video
            key={video.link}
            ref={ref}
            controls
            playsInline
            preload="metadata"
            autoPlay={autoPlay}
            poster={video.poster ?? undefined}
            aria-label={title}
            className={cn('aspect-video w-full rounded-xl bg-slate-100 shadow-(--card-shadow) ring-1 ring-slate-200 dark:bg-white/5 dark:ring-white/10', className)}
        >
            <source src={video.link} type="video/mp4" />
            {video.captions && <track kind="captions" srcLang={locale} label={t('help.video.captions')} src={video.captions} />}
        </video>
    );
});

export default HelpVideo;
