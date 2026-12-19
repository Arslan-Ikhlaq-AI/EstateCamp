import HelpVideo from '@/Components/HelpVideo';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useTranslation } from '@/hooks/use-translation';
import { inLanguage } from '@/lib/help';
import { Link, usePage } from '@inertiajs/react';
import { BookOpenTextIcon, MessageCircleQuestionIcon, SquarePlayIcon } from 'lucide-react';
import { useState } from 'react';

/**
 * The video icon at the top of every page: it plays the video showing how
 * the page works, with ways on to the written guide and to the support team.
 */
export default function PageVideoButton() {
    const { t, locale } = useTranslation();
    const { pageGuide } = usePage().props;
    const [isOpen, setIsOpen] = useState(false);

    if (!pageGuide) {
        return null;
    }

    const title = inLanguage(pageGuide.title, locale);

    return (
        <>
            <Button
                variant="ghost"
                size="icon"
                data-help-button
                aria-label={t('help.video.watchPage', { page: title })}
                title={t('help.video.watchPage', { page: title })}
                onClick={() => setIsOpen(true)}
            >
                <SquarePlayIcon />
            </Button>

            <Dialog open={isOpen} onOpenChange={setIsOpen}>
                <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-4xl">
                    <DialogHeader className="pe-8">
                        <DialogTitle>{title}</DialogTitle>
                        <DialogDescription>{t('help.video.description')}</DialogDescription>
                    </DialogHeader>
                    <HelpVideo videos={pageGuide.videos} title={title} autoPlay />
                    <div className="flex flex-wrap gap-2">
                        <Button variant="outline" nativeButton={false} render={<Link href={route('help.show', pageGuide.key)} />}>
                            <BookOpenTextIcon data-icon="inline-start" />
                            {t('help.readGuide')}
                        </Button>
                        <Button variant="outline" nativeButton={false} render={<Link href={route('support.create', { page: window.location.pathname })} />}>
                            <MessageCircleQuestionIcon data-icon="inline-start" />
                            {t('help.contact.needHelp')}
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}
