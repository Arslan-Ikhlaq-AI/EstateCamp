import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuLabel,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Toggle } from '@/components/ui/toggle';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { ArrowUpIcon, MicIcon, PaperclipIcon, ShieldCheckIcon, WrenchIcon } from 'lucide-react';
import { useState } from 'react';
import { MCP_TOOLS } from './sample-chats';

/**
 * Where you write to Scout: Enter sends, Shift+Enter starts a new line. Under
 * the box, which areas of the MCP server Scout may use, and whether it asks
 * before changing anything (on unless switched off).
 */
export default function Composer({ value, onChange, onSend, isBusy = false, autoFocus = false, className }) {
    const { t } = useTranslation();
    const [areas, setAreas] = useState(() => MCP_TOOLS.map((group) => group.area));
    const [asksFirst, setAsksFirst] = useState(true);
    const toolCount = MCP_TOOLS.filter((group) => areas.includes(group.area)).reduce((total, group) => total + group.tools.length, 0);
    const canSend = value.trim() !== '' && !isBusy;

    const submit = (event) => {
        event.preventDefault();

        if (canSend) {
            onSend(value.trim());
            onChange('');
        }
    };

    const toggleArea = (area, isOn) => setAreas((current) => (isOn ? [...current, area] : current.filter((other) => other !== area)));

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
                dir="auto"
                autoFocus={autoFocus}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                onKeyDown={(event) => event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && submit(event)}
                placeholder={t('assistant.composer.placeholder')}
                className="field-sizing-content block max-h-60 min-h-14 w-full resize-none border-0 bg-transparent px-3 pt-2.5 pb-1 text-[0.9375rem] leading-relaxed placeholder:text-muted-foreground focus:ring-0 focus:outline-none"
            />

            <div className="flex items-center gap-1">
                <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={t('assistant.composer.attach')}>
                    <PaperclipIcon />
                </Button>

                <DropdownMenu>
                    <DropdownMenuTrigger render={<Button type="button" variant="ghost" size="sm" className="text-muted-foreground" />}>
                        <WrenchIcon data-icon="inline-start" />
                        {t('assistant.composer.tools', { count: toolCount })}
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-64">
                        <DropdownMenuGroup>
                            <DropdownMenuLabel>{t('assistant.composer.toolsTitle')}</DropdownMenuLabel>
                            {MCP_TOOLS.map((group) => (
                                <DropdownMenuCheckboxItem key={group.area} checked={areas.includes(group.area)} onCheckedChange={(isOn) => toggleArea(group.area, isOn)}>
                                    {t(`assistant.mcp.areas.${group.area}`)}
                                    <span className="ms-auto text-xs text-muted-foreground tabular-nums">{group.tools.length}</span>
                                </DropdownMenuCheckboxItem>
                            ))}
                        </DropdownMenuGroup>
                    </DropdownMenuContent>
                </DropdownMenu>

                <Toggle
                    size="sm"
                    pressed={asksFirst}
                    onPressedChange={setAsksFirst}
                    aria-label={t('assistant.composer.asksFirst')}
                    className="text-muted-foreground aria-pressed:bg-success/10 aria-pressed:text-success"
                >
                    <ShieldCheckIcon data-icon="inline-start" />
                    <span className="hidden sm:inline">{t('assistant.composer.asksFirst')}</span>
                </Toggle>

                <div className="ms-auto flex items-center gap-1">
                    <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={t('assistant.composer.voice')}>
                        <MicIcon />
                    </Button>
                    <Button
                        type="submit"
                        size="icon"
                        disabled={!canSend}
                        aria-label={t('assistant.composer.send')}
                        className="rounded-full bg-brand-gradient text-white [--sheen:rgb(255_255_255/0.5)] shadow-md shadow-brand-navy/20 hover:bg-brand-gradient disabled:opacity-35 rtl:bg-linear-to-l"
                    >
                        <ArrowUpIcon />
                    </Button>
                </div>
            </div>
        </form>
    );
}
