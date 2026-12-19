import { useTranslation } from '@/hooks/use-translation';
import { downloadLink, formatLength, GUIDE_SECTIONS, GUIDE_TONES, inLanguage } from '@/lib/help';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { DownloadIcon, FileTextIcon, PlayIcon } from 'lucide-react';

/** A guide's file of `kind` in the language shown, never in the other one. */
export const guideFile = (guide, kind, locale) => guide.files[kind]?.[locale] ?? null;

/**
 * A video's cover: a picture of the page it is about, lying on the colour
 * of its part of the help, with the play button in that colour.
 */
export function VideoCover({ guide, large = false, className }) {
    const { locale } = useTranslation();
    const video = guideFile(guide, 'video', locale);
    const Icon = GUIDE_SECTIONS[guide.section];
    const tone = GUIDE_TONES[guide.section];

    return (
        <span className={cn('relative flex aspect-video items-end justify-center overflow-hidden', tone.wash, large ? 'px-6 pt-6 sm:px-9 sm:pt-8' : 'px-5 pt-5', className)}>
            {video?.poster ? (
                <img
                    src={video.poster}
                    alt=""
                    loading="lazy"
                    className="size-full rounded-t-lg bg-white object-cover object-top shadow-[0_2px_18px_rgb(11_26_92/0.13)] ring-1 ring-slate-900/8 dark:bg-white/10 dark:brightness-90"
                />
            ) : (
                <Icon className={cn('m-auto size-9', tone.ink)} />
            )}
            {video && (
                <span className="absolute inset-0 flex items-center justify-center">
                    <span className={cn('flex items-center justify-center rounded-full shadow-[0_4px_14px_rgb(11_26_92/0.28)] ring-4 ring-white', tone.solid, large ? 'size-16' : 'size-12')}>
                        <PlayIcon className={cn('translate-x-px fill-current', large ? 'size-6' : 'size-[1.125rem]')} />
                    </span>
                </span>
            )}
        </span>
    );
}

/**
 * One guide as its video: the cover in a white frame, then its title, its
 * length and what it is about.
 */
export function VideoCard({ guide }) {
    const { locale } = useTranslation();
    const duration = guideFile(guide, 'video', locale)?.duration;

    return (
        <Link
            href={route('help.show', guide.key)}
            className="group/guide flex flex-col rounded-[1.25rem] bg-card p-2 shadow-(--card-shadow) ring-1 ring-slate-200/80 transition-shadow outline-none hover:shadow-(--elevated-shadow-hover) focus-visible:ring-3 focus-visible:ring-ring/50 dark:ring-white/10"
        >
            <VideoCover guide={guide} className="rounded-[0.875rem]" />
            <span className="flex flex-col gap-1 px-3 pt-3.5 pb-3">
                <span className="flex items-baseline justify-between gap-3">
                    <span className="font-display text-[1.0625rem] leading-snug font-bold tracking-[-0.015em] text-heading underline-offset-4 group-hover/guide:underline">{inLanguage(guide.title, locale)}</span>
                    {duration && (
                        <bdi dir="ltr" className={cn('shrink-0 text-sm font-semibold tabular-nums', GUIDE_TONES[guide.section].ink)}>
                            {formatLength(duration)}
                        </bdi>
                    )}
                </span>
                <span className="line-clamp-2 text-[0.9375rem] text-pretty text-muted-foreground">{inLanguage(guide.summary, locale)}</span>
            </span>
        </Link>
    );
}

/**
 * One guide as its document: press it to read, or save it as a PDF.
 */
export function DocumentRow({ guide }) {
    const { t, locale } = useTranslation();
    const title = inLanguage(guide.title, locale);
    const document = guideFile(guide, 'document', locale);

    return (
        <li className="group/guide relative flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-muted/50 sm:gap-4 sm:px-5">
            <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', GUIDE_TONES[guide.section].wash, GUIDE_TONES[guide.section].ink)}>
                <FileTextIcon className="size-5" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Link href={route('help.show', guide.key)} className="text-[0.9375rem] font-semibold text-heading outline-none after:absolute after:inset-0 focus-visible:underline">
                    {title}
                </Link>
                <span className="line-clamp-1 text-sm text-muted-foreground">{inLanguage(guide.summary, locale)}</span>
            </span>
            {document && (
                <a
                    href={downloadLink(document.link)}
                    aria-label={t('help.downloadOf', { title })}
                    className="relative flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-brand-royal ring-1 ring-slate-200 transition-colors outline-none hover:bg-blue-50 hover:ring-brand-blue/30 focus-visible:ring-3 focus-visible:ring-ring/50 dark:text-brand-cyan dark:ring-white/10 dark:hover:bg-white/5"
                >
                    <DownloadIcon className="size-4" />
                    PDF
                </a>
            )}
        </li>
    );
}
