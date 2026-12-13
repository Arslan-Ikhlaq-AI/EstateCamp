import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useTranslation } from '@/hooks/use-translation';
import { SparklesIcon } from 'lucide-react';

/**
 * Said when someone presses a button the quotations preview cannot carry
 * out yet (sending, reminders, saving): what it will do once quotations
 * have a backend. `action` names the button, or null when closed.
 */
export default function PreviewDialog({ action, onClose }) {
    const { t } = useTranslation();

    return (
        <Dialog open={action !== null} onOpenChange={(isOpen) => !isOpen && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <span className="mb-2 flex size-11 items-center justify-center rounded-xl bg-gold/20 text-gold-ink">
                        <SparklesIcon className="size-5" />
                    </span>
                    <DialogTitle>{t('quotations.previewDialog.title', { action: action ?? '' })}</DialogTitle>
                    <DialogDescription className="text-[0.9375rem]">{t('quotations.previewDialog.description')}</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button onClick={onClose}>{t('quotations.previewDialog.ok')}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
