import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useTranslation } from '@/hooks/use-translation';
import { TICKET_CATEGORIES, TICKET_TONES } from '@/lib/help';
import { cn } from '@/lib/utils';
import HelpTitle from '@/Pages/Help/Partials/HelpTitle';
import { Link } from '@inertiajs/react';

const { problem: ProblemIcon, ...OTHER_TOPICS } = TICKET_CATEGORIES;

/**
 * Writing to the EstateCamp team: reporting a problem first, then the other
 * things a ticket can be about, each in its own colour.
 */
export default function ContactSection() {
    const { t } = useTranslation();

    return (
        <section aria-labelledby="contact-title" data-help="contact" className="@container">
            <Card className="grid gap-0 rounded-[1.25rem] p-2 @4xl:grid-cols-[min(42%,32rem)_minmax(0,1fr)]">
                <div className={cn('flex flex-col items-start justify-center gap-4 rounded-[0.875rem] px-5 py-6 sm:px-7', TICKET_TONES.problem.wash)}>
                    <div className="flex flex-col gap-1.5">
                        <HelpTitle id="contact-title" title={t('help.contact.title')} accent={t('help.contact.accent')} />
                        <p className="text-[0.9375rem] text-pretty">{t('help.contact.hints.problem')}</p>
                    </div>
                    <Button size="lg" nativeButton={false} className="px-5" render={<Link href={route('support.create', { about: 'problem' })} />}>
                        <ProblemIcon data-icon="inline-start" />
                        {t('help.contact.about.problem')}
                    </Button>
                </div>

                <ul className="grid @lg:grid-cols-2 @4xl:ps-2">
                    {Object.entries(OTHER_TOPICS).map(([topic, Icon]) => (
                        <li key={topic}>
                            <Link
                                href={route('support.create', { about: topic })}
                                className="flex h-full items-center gap-4 rounded-[0.875rem] px-4 py-4 transition-colors outline-none hover:bg-slate-50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:px-5 dark:hover:bg-white/5"
                            >
                                <span aria-hidden="true" className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl', TICKET_TONES[topic].solid)}>
                                    <Icon className="size-5" />
                                </span>
                                <span className="flex min-w-0 flex-col">
                                    <span className="font-display text-base font-bold tracking-[-0.01em] text-heading">{t(`help.contact.about.${topic}`)}</span>
                                    <span className="text-[0.9375rem] text-muted-foreground">{t(`help.contact.hints.${topic}`)}</span>
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
            </Card>
        </section>
    );
}
