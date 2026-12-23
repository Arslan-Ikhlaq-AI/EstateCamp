import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { ArrowRightIcon, PlayIcon } from 'lucide-react';

/**
 * The button that opens the introduction video again, with how long it is.
 * `onDark` is for the royal-blue band on narrow screens.
 */
export function IntroVideoButton({ video, onOpen, onDark = false, className }) {
    return (
        <button
            type="button"
            onClick={onOpen}
            aria-haspopup="dialog"
            className={cn(
                'group/intro inline-flex h-10 items-center gap-2.5 rounded-full ps-1 pe-4 text-sm font-semibold whitespace-nowrap outline-none focus-visible:ring-3',
                onDark ? 'bg-white/12 text-white ring-1 ring-white/30 hover:bg-white/20 focus-visible:ring-sidebar-ring' : 'bg-white text-heading shadow-xs ring-1 ring-slate-200 hover:ring-brand-blue/35 focus-visible:ring-ring/50',
                className,
            )}
        >
            <span aria-hidden="true" className="relative flex size-8 items-center justify-center rounded-full bg-linear-to-br from-brand-cyan to-brand-royal text-white shadow-md shadow-brand-royal/30">
                <span className="absolute inset-0 rounded-full bg-brand-cyan/45 motion-safe:animate-ping-soft" />
                <PlayIcon className="relative size-3.5 translate-x-px fill-current" />
            </span>
            How it works
            <span className={cn('font-medium tabular-nums', onDark ? 'text-white/70' : 'text-slate-500')}>{video.minutes} min</span>
        </button>
    );
}

/**
 * The video showing how EstateCamp works, over the sign-up page, opened
 * from "How it works": played in YouTube's, Vimeo's or Google Drive's own
 * player when it is one of theirs, else as a file.
 */
export default function IntroVideo({ video, open, onOpenChange }) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[calc(100svh-2rem)] flex-col gap-0 overflow-hidden p-0 font-display ring-white/10 sm:max-w-4xl" showCloseButton={false}>
                <header className="flex items-center gap-3.5 bg-sidebar bg-(image:--sidebar-image) px-5 py-4 text-white sm:px-6">
                    <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-white text-brand-blue shadow-lg shadow-black/20">
                        <PlayIcon className="size-5 translate-x-px fill-current" />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <DialogTitle className="text-lg leading-tight font-extrabold tracking-[-0.02em] text-white">
                            See how EstateCamp works <span className="font-serif text-[1.1em] font-normal tracking-normal text-brand-sun italic">in {video.minutes} minutes</span>
                        </DialogTitle>
                        <DialogDescription className="text-[0.8125rem] text-white/75">From setting up your company to rooms, contracts, cheques and payments.</DialogDescription>
                    </div>
                    <Button variant="glass" size="sm" className="shrink-0 max-sm:hidden" onClick={() => onOpenChange(false)}>
                        Close
                    </Button>
                </header>

                <div className="bg-[#050a2a]">
                    {video.embedUrl ? (
                        <iframe
                            src={video.embedUrl}
                            title="How EstateCamp works"
                            allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
                            allowFullScreen
                            className="aspect-video max-h-[calc(100svh-12rem)] w-full border-0"
                        />
                    ) : (
                        <video controls playsInline preload="metadata" aria-label="How EstateCamp works" className="aspect-video max-h-[calc(100svh-12rem)] w-full">
                            <source src={video.url} />
                        </video>
                    )}
                </div>

                <footer className="flex justify-end border-t bg-white px-5 py-3.5 sm:px-6">
                    <Button variant="brand" className="h-11 px-5 shadow-lg shadow-brand-blue/25 max-sm:w-full" onClick={() => onOpenChange(false)}>
                        Set up my company
                        <ArrowRightIcon data-icon="inline-end" className="transition-transform group-hover/button:translate-x-0.5 rtl:rotate-180" />
                    </Button>
                </footer>
            </DialogContent>
        </Dialog>
    );
}
