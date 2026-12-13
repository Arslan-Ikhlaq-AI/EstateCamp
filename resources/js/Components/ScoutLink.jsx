import { useTranslation } from '@/hooks/use-translation';
import { forwardRef } from 'react';

/**
 * The browser tab Scout opens in. Every link names the same tab, so opening
 * Scout again brings that tab back instead of stacking up new ones.
 */
const SCOUT_TAB = 'estatecamp-scout';

/**
 * A link that opens Scout, the AI assistant, in a tab of its own, so the
 * page you are on stays as it was. Pass `chat` to open one of its chats.
 */
const ScoutLink = forwardRef(function ScoutLink({ chat, children, ...props }, ref) {
    const { t } = useTranslation();

    return (
        <a ref={ref} href={chat ? route('assistant', { chat }) : route('assistant')} target={SCOUT_TAB} {...props}>
            {children}
            <span className="sr-only"> {t('assistant.opensNewTab')}</span>
        </a>
    );
});

export default ScoutLink;
