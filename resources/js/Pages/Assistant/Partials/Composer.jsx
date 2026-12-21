import { Button } from '@/components/ui/button';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { ArrowUpIcon, ShieldCheckIcon, WrenchIcon } from 'lucide-react';

const MAX_LENGTH = 4000;

// From here down, the questions left today or this month are told.
const FEW_LEFT = 25;

/**
 * Where you write to Scout: Enter sends, Shift+Enter starts a new line. Under
 * the box, what Scout can do, that it saves nothing by itself, and how many
 * questions the company has left, today or this month, once they run low.
 */
export default function Composer({ value, onChange, onSend, onOpenTools, toolCount, questionsLeft, isBusy = false, autoFocus = false, className }) {
    const { t } = useTranslation();
    const canSend = value.trim() !== '' && !isBusy && questionsLeft.count > 0;

    const submit = (event) => {
        event.preventDefault();

        if (canSend) {
            onSend(value.trim());
            onChange('');
        }
    };

    return (
        <form
            onSubmit={submit}
            className={cn(
                'rounded-[1.375rem] border bg-card p-2 shadow-(--overlay-shadow) transition-[border-color,box-shadow] focus-within:border-brand-cyan/50 focus-within:ring-4 focus-within:ring-brand-cyan/10',
                className,
            )}
        >
            <label htmlFor="scout-prompt" className="sr-only">
                {t('assistant.composer.label')}
            </label>
            <textarea
                id="scout-prompt"
                rows={1}
                // An empty box reads the way the app does, so its hint sits on the right side.
                dir={value === '' ? undefined : 'auto'}
                autoFocus={autoFocus}
                maxLength={MAX_LENGTH}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                onKeyDown={(event) => event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && submit(event)}
                placeholder={t('assistant.composer.placeholder')}
                className="field-sizing-content block max-h-60 min-h-14 w-full resize-none border-0 bg-transparent px-3 pt-2.5 pb-1 text-[0.9375rem] leading-relaxed placeholder:text-muted-foreground focus:ring-0 focus:outline-none"
            />

            <div className="flex items-center gap-1">
                <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={onOpenTools}>
                    <WrenchIcon data-icon="inline-start" />
                    {t('assistant.composer.tools', { count: toolCount })}
                </Button>

                <span className="hidden h-7 items-center gap-1.5 rounded-md bg-success/10 px-2.5 text-[0.8125rem] font-medium text-success sm:flex">
                    <ShieldCheckIcon className="size-3.5" />
                    {t('assistant.composer.asksFirst')}
                </span>

                <div className="ms-auto flex items-center gap-3">
                    {questionsLeft.count <= FEW_LEFT && (
                        <span className={cn('text-xs tabular-nums', questionsLeft.count === 0 ? 'font-medium text-destructive' : 'text-muted-foreground')}>
                            {t(`assistant.composer.left.${questionsLeft.per}`, { count: questionsLeft.count })}
                        </span>
                    )}
                    <Button
                        type="submit"
                        size="icon"
                        disabled={!canSend}
                        aria-label={t('assistant.composer.send')}
                        className="rounded-full bg-brand-gradient text-white [--sheen:rgb(255_255_255/0.5)] shadow-md shadow-brand-navy/20 hover:bg-brand-gradient disabled:opacity-35"
                    >
                        <ArrowUpIcon />
                    </Button>
                </div>
            </div>
        </form>
    );
}
