import HelpVideo from '@/Components/HelpVideo';
import PageHeader from '@/Components/PageHeader';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useTranslation } from '@/hooks/use-translation';
import { downloadLink, formatLength, GUIDE_TONES, inLanguage } from '@/lib/help';
import { cn } from '@/lib/utils';
import { guideFile } from '@/Pages/Help/Partials/GuideCovers';
import { Head, Link } from '@inertiajs/react';
import { ChevronRightIcon, DownloadIcon, LightbulbIcon, MessageCircleQuestionIcon, PlayIcon } from 'lucide-react';
import { useRef } from 'react';

/**
 * One step of the guide, with a button playing it in the video.
 */
function Step({ step, number, startsAt, onPlay, tone }) {
    const { t, locale } = useTranslation();

    return (
        <li className="flex items-start gap-4 px-4 py-5 sm:px-6">
            <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-full font-display text-base font-bold tabular-nums', tone.solid)}>{number}</span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
                <h3 className="font-display text-[1.0625rem] leading-9 font-bold tracking-[-0.01em] text-heading">{inLanguage(step.title, locale)}</h3>
                <p className="max-w-3xl text-base leading-relaxed text-pretty">{inLanguage(step.text, locale)}</p>
            </div>
            {startsAt !== undefined && (
                <Button variant="outline" size="sm" className="rounded-full tabular-nums" aria-label={t('help.guide.playStep', { number })} onClick={() => onPlay(startsAt)}>
                    <PlayIcon data-icon="inline-start" className={cn('fill-current', tone.ink)} />
                    <span dir="ltr">{formatLength(startsAt)}</span>
                </Button>
            )}
        </li>
    );
}

/**
 * How to use one page of the app: its video, the steps in words, tips, the
 * document to keep, and the guides next to it.
 */
export default function HelpShow({ guide, related }) {
    const { t, locale } = useTranslation();
    const video = useRef(null);
    const title = inLanguage(guide.title, locale);
    const document = guideFile(guide, 'document', locale);
    const chapters = guideFile(guide, 'video', locale)?.chapters ?? [];

    const playFrom = (seconds) => {
        video.current.currentTime = seconds;
        video.current.play();
        video.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };

    return (
        <DashboardLayout>
            <Head title={title} />
            <PageHeader
                breadcrumbs={[{ label: t('help.title'), href: route('help') }, { label: title }]}
                title={title}
                description={inLanguage(guide.summary, locale)}
                actions={
                    document && (
                        <Button variant="outline" nativeButton={false} className="h-10 rounded-full px-5 font-semibold" render={<a href={downloadLink(document.link)} />}>
                            <DownloadIcon data-icon="inline-start" />
                            {t('help.download')}
                        </Button>
                    )
                }
            />

            <div className="grid items-start gap-6 xl:grid-cols-3">
                <div className="flex min-w-0 flex-col gap-6 xl:col-span-2">
                    <Card className="rounded-[1.25rem] p-2">
                        <HelpVideo ref={video} videos={guide.files.video} title={title} className="rounded-[0.875rem] shadow-none" />
                    </Card>

                    <Card id="steps" className="scroll-mt-24 gap-0 py-0">
                        <div className="flex flex-col gap-1 border-b px-4 py-4 sm:px-6">
                            <h2 className="font-display text-xl font-extrabold tracking-[-0.02em] text-heading">{t('help.guide.steps')}</h2>
                            {guide.menu && (
                                <p className="flex flex-wrap items-center gap-1.5 text-[0.9375rem] text-muted-foreground">
                                    {t('help.guide.findIt')}
                                    {guide.menu[locale].map((name, index) => (
                                        <span key={index} className="flex items-center gap-1.5 font-semibold text-foreground">
                                            {index > 0 && <ChevronRightIcon className="size-4 text-muted-foreground rtl:-scale-x-100" />}
                                            {name}
                                        </span>
                                    ))}
                                </p>
                            )}
                        </div>
                        <ol className="flex flex-col divide-y">
                            {guide.steps.map((step, index) => (
                                <Step key={index} step={step} number={index + 1} startsAt={chapters[index]} onPlay={playFrom} tone={GUIDE_TONES[guide.section]} />
                            ))}
                        </ol>
                    </Card>
                </div>

                <aside className="flex flex-col gap-4 xl:sticky xl:top-24">
                    {guide.tips.length > 0 && (
                        <Card className="gap-3 bg-amber-50/80 ring-amber-500/20 dark:bg-amber-400/10 dark:ring-amber-400/20">
                            <h2 className="flex items-center gap-2 px-(--card-spacing) text-base font-bold text-heading">
                                <LightbulbIcon className="size-5 text-amber-600 dark:text-amber-300" />
                                {t('help.guide.tips')}
                            </h2>
                            <ul className="flex flex-col gap-2.5 px-(--card-spacing) text-[0.9375rem] leading-relaxed">
                                {guide.tips.map((tip, index) => (
                                    <li key={index}>{inLanguage(tip, locale)}</li>
                                ))}
                            </ul>
                        </Card>
                    )}

                    {related.length > 0 && (
                        <Card className="gap-3 pb-2">
                            <h2 className="px-(--card-spacing) text-base font-bold text-heading">{t('help.guide.related')}</h2>
                            <ul className="flex max-h-96 flex-col overflow-y-auto border-t">
                                {related.map((other) => (
                                    <li key={other.key}>
                                        <Link
                                            href={route('help.show', other.key)}
                                            className="flex items-center gap-2 px-(--card-spacing) py-2.5 text-[0.9375rem] font-medium outline-none hover:bg-muted/60 hover:text-brand-royal focus-visible:bg-muted dark:hover:text-brand-cyan"
                                        >
                                            <span className="min-w-0 flex-1">{inLanguage(other.title, locale)}</span>
                                            <ChevronRightIcon className="size-4 text-muted-foreground rtl:-scale-x-100" />
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </Card>
                    )}

                    <Card className="items-start gap-3 px-(--card-spacing)">
                        <h2 className="text-base font-bold text-heading">{t('help.guide.stuck')}</h2>
                        <p className="text-[0.9375rem] text-muted-foreground">{t('help.guide.stuckHint')}</p>
                        <Button nativeButton={false} className="rounded-full px-5 font-semibold" render={<Link href={route('support.create', { about: 'question', page: title })} />}>
                            <MessageCircleQuestionIcon data-icon="inline-start" />
                            {t('help.contact.needHelp')}
                        </Button>
                    </Card>
                </aside>
            </div>
        </DashboardLayout>
    );
}
