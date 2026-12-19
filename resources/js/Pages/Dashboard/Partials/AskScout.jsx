import ScoutMark from '@/Components/ScoutMark';
import { useTranslation } from '@/hooks/use-translation';
import { markAsked, SCOUT_TAB } from '@/lib/scout';
import { cn } from '@/lib/utils';
import { ArrowUpIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

/** Questions typed out in the empty box, one after another. */
const EXAMPLES = ['expiring', 'collections', 'emptyRooms', 'cheques'];

// Milliseconds between letters while typing and erasing, and how long a finished question stays.
const TYPE_DELAY = 45;
const ERASE_DELAY = 18;
const HOLD_DELAY = 2600;

/**
 * An example question typing itself out where the placeholder goes, then
 * the next one. It stands still, written in full, while `isPaused` and for
 * people who ask for less motion.
 */
function TypedExamples({ isPaused }) {
    const { t } = useTranslation();
    const [{ index, length, isErasing }, setStep] = useState({ index: 0, length: 0, isErasing: false });
    const [isStill] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const text = t(`assistant.box.examples.${EXAMPLES[index]}`);
    const isStopped = isPaused || isStill;

    useEffect(() => {
        if (isStopped) {
            return undefined;
        }

        const isFull = length >= text.length;
        const delay = isErasing ? ERASE_DELAY : isFull ? HOLD_DELAY : TYPE_DELAY;

        const timer = setTimeout(() => {
            if (isErasing) {
                setStep(length <= 1 ? { index: (index + 1) % EXAMPLES.length, length: 0, isErasing: false } : { index, length: length - 1, isErasing });
            } else {
                setStep(isFull ? { index, length, isErasing: true } : { index, length: length + 1, isErasing });
            }
        }, delay);

        return () => clearTimeout(timer);
    }, [index, length, isErasing, isStopped, text]);

    return (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center text-slate-500 dark:text-slate-400">
            <span className="truncate">{isStopped ? text : text.slice(0, length)}</span>
            {!isStopped && <span className="ms-0.5 h-[1.1em] w-0.5 shrink-0 animate-pulse rounded-full bg-brand-blue dark:bg-brand-cyan" />}
        </span>
    );
}

/**
 * The box to ask ECScout, the AI assistant, from the dashboard: light runs
 * round its edge and example questions type themselves under its name.
 * Sending a question opens ECScout in a tab of its own, already answering,
 * and leaves the dashboard as it was.
 */
export default function AskScout({ className }) {
    const { t } = useTranslation();
    const [question, setQuestion] = useState('');
    const [isFocused, setIsFocused] = useState(false);

    const submit = () => {
        markAsked(question.trim());
        // Emptied only once the browser has read the form.
        setTimeout(() => setQuestion(''), 0);
    };

    return (
        <form action={route('assistant')} method="get" target={SCOUT_TAB} role="search" onSubmit={submit} className={cn('group/ask relative isolate rounded-full p-0.5', className)}>
            <span
                aria-hidden="true"
                className="absolute -inset-1 -z-20 rounded-full bg-linear-to-r from-brand-cyan via-violet-400 to-amber-300 opacity-30 blur-md transition-opacity duration-300 group-focus-within/ask:opacity-60"
            />
            <span aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden rounded-full bg-brand-blue/25">
                <span className="absolute top-1/2 left-1/2 aspect-square w-[104%] -translate-x-1/2 -translate-y-1/2 bg-[conic-gradient(from_0deg,transparent_0%,#1cb5e0_14%,#8b5cf6_24%,#f5b415_34%,transparent_48%,transparent_52%,#1cb5e0_66%,#8b5cf6_76%,#f5b415_86%,transparent_100%)] motion-safe:animate-[spin_9s_linear_infinite]" />
            </span>

            <span className="flex h-12 items-center gap-2.5 rounded-full bg-white ps-1.5 pe-1.5 dark:bg-[#0b1130]">
                <ScoutMark className="size-9 rounded-full" />
                <label className="flex min-w-0 flex-1 cursor-text flex-col">
                    <span className="flex items-center gap-1.5 text-[0.75rem] leading-3.5 font-extrabold tracking-[-0.01em] text-brand-royal dark:text-brand-cyan">
                        {t('assistant.name')}
                        <span className="rounded-[5px] bg-linear-to-r from-brand-royal to-violet-600 px-1 text-[0.5625rem] leading-3 font-bold tracking-wide text-white">{t('assistant.ai')}</span>
                    </span>
                    <span className="relative flex h-5 items-center text-[0.875rem]">
                        {question === '' && <TypedExamples isPaused={isFocused} />}
                        <input
                            type="text"
                            name="prompt"
                            value={question}
                            // An empty box follows the page's direction; a question its own language's.
                            dir={question === '' ? undefined : 'auto'}
                            autoComplete="off"
                            enterKeyHint="send"
                            maxLength={500}
                            aria-label={t('assistant.box.label')}
                            onChange={(event) => setQuestion(event.target.value)}
                            onFocus={() => setIsFocused(true)}
                            onBlur={() => setIsFocused(false)}
                            className="relative h-full w-full min-w-0 border-0 bg-transparent p-0 text-[length:inherit] font-medium text-heading focus:ring-0 focus:outline-none"
                        />
                    </span>
                </label>
                <button
                    type="submit"
                    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-white shadow-md shadow-brand-royal/35 transition-[translate,box-shadow] outline-none hover:-translate-y-px hover:shadow-lg hover:shadow-brand-royal/40 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                    <ArrowUpIcon aria-hidden="true" className="size-4" />
                    <span className="sr-only">
                        {t('assistant.ask')} {t('assistant.opensNewTab')}
                    </span>
                </button>
            </span>
        </form>
    );
}
