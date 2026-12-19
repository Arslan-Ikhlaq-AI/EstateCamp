import HelpVideo from '@/Components/HelpVideo';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useTranslation } from '@/hooks/use-translation';
import { inLanguage } from '@/lib/help';
import { cn } from '@/lib/utils';
import { guideFile, VideoCover } from '@/Pages/Help/Partials/GuideCovers';
import HelpTitle from '@/Pages/Help/Partials/HelpTitle';
import { Link } from '@inertiajs/react';
import { CheckIcon, CopyIcon, MailIcon } from 'lucide-react';
import { useState } from 'react';

/** WhatsApp's own mark, which the icon set does not have. */
function WhatsAppMark({ className }) {
    return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
            <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.65.08-.3-.15-1.26-.46-2.4-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.14.3-.35.45-.53.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.91-2.2-.24-.58-.49-.5-.67-.51l-.57-.01c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.07c.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.7.63.71.22 1.36.19 1.87.12.57-.09 1.76-.72 2.01-1.42.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.79h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.9-9.88a9.83 9.83 0 0 1 9.87 9.89c0 5.45-4.43 9.88-9.88 9.88m8.41-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.9c0 2.09.55 4.14 1.59 5.94L.06 24l6.3-1.65a11.88 11.88 0 0 0 5.69 1.45h.01c6.55 0 11.89-5.34 11.89-11.89 0-3.18-1.24-6.17-3.49-8.42" />
        </svg>
    );
}

/**
 * The video of the whole app: its cover until it is pressed, then it plays
 * in the same place.
 */
function StartVideo({ guide }) {
    const { t, locale } = useTranslation();
    const [isPlaying, setIsPlaying] = useState(false);
    const title = inLanguage(guide.title, locale);
    const frame = 'rounded-[0.875rem]';

    if (isPlaying || !guideFile(guide, 'video', locale)) {
        return <HelpVideo videos={guide.files.video} title={title} autoPlay={isPlaying} className={cn(frame, 'shadow-none ring-0')} />;
    }

    return (
        <button
            type="button"
            aria-label={t('help.video.watchPage', { page: title })}
            onClick={() => setIsPlaying(true)}
            className="group/guide block w-full cursor-pointer rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
            <VideoCover guide={guide} large className={frame} />
        </button>
    );
}

/**
 * One direct way to reach the team: its name, the address itself, and the
 * button opening it.
 */
function ContactLine({ icon, iconClassName, name, children, action }) {
    return (
        <li className="flex flex-wrap items-center gap-x-3.5 gap-y-3 py-4 last:pb-0 sm:gap-x-4">
            <span aria-hidden="true" className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl text-white', iconClassName)}>
                {icon}
            </span>
            <span className="flex min-w-0 flex-1 basis-60 flex-col">
                <span className="text-sm text-muted-foreground">{name}</span>
                {children}
            </span>
            {action}
        </li>
    );
}

/**
 * The first thing on the help page: the video of the whole app, beside the
 * team's email address and WhatsApp number. `guide` is missing until the
 * guides are saved, `contact.whatsapp` until the team has set a number.
 */
export default function StartSection({ guide, contact }) {
    const { t } = useTranslation();
    const [isCopied, setIsCopied] = useState(false);
    const address = 'truncate font-display text-[1.0625rem] font-bold max-sm:text-[0.9375rem] tracking-[-0.01em] text-heading';

    const copyEmail = async () => {
        await navigator.clipboard?.writeText(contact.email);
        setIsCopied(true);
        setTimeout(() => setIsCopied(false), 2000);
    };

    return (
        <div className="@container">
            <Card className={cn('grid items-center gap-5 rounded-[1.25rem] p-2 @4xl:gap-10', guide && '@4xl:grid-cols-[min(42%,32rem)_minmax(0,1fr)] @4xl:pe-10')}>
                {guide && <StartVideo key={guide.key} guide={guide} />}

                <div className="flex min-w-0 flex-col px-3 pb-4 @4xl:px-0 @4xl:py-4">
                    {guide && (
                        <div className="flex flex-col items-start gap-2 pb-5">
                            <HelpTitle title={t('help.start.title')} accent={t('help.start.accent')} isUnderlined className="text-2xl" />
                            <p className="text-[0.9375rem] text-muted-foreground">
                                {t('help.start.description')}{' '}
                                <Link
                                    href={`${route('help.show', guide.key)}#steps`}
                                    className="rounded-sm font-semibold text-brand-royal underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 dark:text-brand-cyan"
                                >
                                    {t('help.start.read')}
                                </Link>
                            </p>
                        </div>
                    )}

                    <ul className={cn('flex flex-col divide-y', guide && 'border-t')}>
                        <ContactLine
                            icon={<MailIcon className="size-5" />}
                            iconClassName="bg-brand-blue"
                            name={t('help.contact.email')}
                            action={
                                <Button variant="outline" nativeButton={false} render={<a href={`mailto:${contact.email}`} />}>
                                    {t('help.contact.writeEmail')}
                                </Button>
                            }
                        >
                            <span className="flex min-w-0 items-center gap-1">
                                <bdi dir="ltr" className={address}>
                                    {contact.email}
                                </bdi>
                                <Button variant="ghost" size="icon-sm" aria-label={t(isCopied ? 'help.contact.copied' : 'help.contact.copyEmail')} onClick={copyEmail}>
                                    {isCopied ? <CheckIcon className="text-success" /> : <CopyIcon className="text-muted-foreground" />}
                                </Button>
                            </span>
                        </ContactLine>

                        <ContactLine
                            icon={<WhatsAppMark className="size-6" />}
                            iconClassName="bg-[#1fa855]"
                            name="WhatsApp"
                            action={
                                contact.whatsapp && (
                                    <Button
                                        variant="outline"
                                        nativeButton={false}
                                        render={<a href={`https://wa.me/${contact.whatsapp}?text=${encodeURIComponent(t('help.contact.whatsappText'))}`} target="_blank" rel="noopener noreferrer" />}
                                    >
                                        {t('help.contact.openWhatsapp')}
                                    </Button>
                                )
                            }
                        >
                            {contact.whatsapp ? (
                                <bdi dir="ltr" className={cn(address, 'self-start tabular-nums')}>
                                    {contact.whatsappNumber}
                                </bdi>
                            ) : (
                                <span className="text-[0.9375rem] font-medium">{t('help.contact.whatsappSoon')}</span>
                            )}
                        </ContactLine>
                    </ul>
                </div>
            </Card>
        </div>
    );
}
