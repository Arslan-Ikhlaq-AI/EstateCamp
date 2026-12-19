import FlashMessages from '@/Components/FlashMessages';
import { ListSearch } from '@/Components/ListToolbar';
import PageHeader from '@/Components/PageHeader';
import { ListEmpty } from '@/Components/RecordList';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Card } from '@/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useTranslation } from '@/hooks/use-translation';
import { GUIDE_SECTIONS, GUIDE_TONES, inLanguage } from '@/lib/help';
import { cn } from '@/lib/utils';
import ContactSection from '@/Pages/Help/Partials/ContactSection';
import { DocumentRow, VideoCard } from '@/Pages/Help/Partials/GuideCovers';
import HelpTitle from '@/Pages/Help/Partials/HelpTitle';
import StartSection from '@/Pages/Help/Partials/StartSection';
import TicketRow from '@/Pages/Help/Partials/TicketRow';
import { Head } from '@inertiajs/react';
import { FileTextIcon, PlayIcon, SearchXIcon } from 'lucide-react';
import { useState } from 'react';

const GETTING_STARTED = 'getting-started';

/**
 * The user's own tickets, the last one to move first.
 */
function MyTickets({ tickets }) {
    const { t } = useTranslation();

    return (
        <section aria-labelledby="tickets-title" className="flex flex-col gap-3">
            <HelpTitle id="tickets-title" title={t('help.tickets.mine')} />
            <Card className="gap-0 py-0">
                <ul className="flex flex-col divide-y">
                    {tickets.map((ticket) => (
                        <TicketRow key={ticket.id} ticket={ticket} href={route('support.show', ticket.id)} />
                    ))}
                </ul>
            </Card>
        </section>
    );
}

/**
 * Every guide the user may open, as videos or as documents, grouped like the
 * menu and searched in both languages.
 */
function Guides({ guides }) {
    const { t, locale } = useTranslation();
    const [search, setSearch] = useState('');
    const [kind, setKind] = useState('videos');
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const shown = guides.filter((guide) => {
        // Its video is already at the top of the page.
        if (guide.key === GETTING_STARTED && kind === 'videos' && words.length === 0) {
            return false;
        }

        const text = [...Object.values(guide.title), ...Object.values(guide.summary)].join(' ').toLowerCase();

        return words.every((word) => text.includes(word));
    });

    return (
        <section aria-labelledby="guides-title" data-help="guides" className="flex flex-col gap-7">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                <div className="flex flex-col gap-1">
                    <HelpTitle id="guides-title" title={t('help.guides.title')} accent={t('help.guides.accent')} />
                    <p className="text-[0.9375rem] text-muted-foreground">{t('help.guides.description')}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                    <ToggleGroup aria-label={t('help.guides.show')} variant="outline" spacing={0} value={[kind]} onValueChange={([value]) => value && setKind(value)}>
                        <ToggleGroupItem value="videos">
                            <PlayIcon data-icon="inline-start" />
                            {t('help.guides.videos')}
                        </ToggleGroupItem>
                        <ToggleGroupItem value="documents">
                            <FileTextIcon data-icon="inline-start" />
                            {t('help.guides.documents')}
                        </ToggleGroupItem>
                    </ToggleGroup>
                    <div data-help="search" className="max-sm:w-full">
                        <ListSearch id="help-search" value={search} onChange={setSearch} placeholder={t('help.guides.searchPlaceholder')} label={t('help.guides.search')} />
                    </div>
                </div>
            </div>

            {shown.length === 0 ? (
                <Card className="py-0">
                    <ListEmpty icon={SearchXIcon} title={t('help.guides.noResults')} description={t('help.guides.noResultsHint')} />
                </Card>
            ) : (
                Object.entries(GUIDE_SECTIONS).map(([section, Icon]) => {
                    const inSection = shown.filter((guide) => guide.section === section);

                    return (
                        inSection.length > 0 && (
                            <div key={section} className="grid items-start gap-4 border-t pt-7 xl:grid-cols-[11.5rem_minmax(0,1fr)] xl:gap-6">
                                <h3 className="flex items-center gap-3 font-display text-[1.0625rem] leading-snug font-bold tracking-[-0.015em] text-heading xl:sticky xl:top-24">
                                    <span aria-hidden="true" className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', GUIDE_TONES[section].solid)}>
                                        <Icon className="size-5" />
                                    </span>
                                    {t(`help.sections.${section}`)}
                                </h3>
                                {kind === 'videos' ? (
                                    <div className="@container">
                                        <div className="grid gap-5 @lg:grid-cols-2 @3xl:grid-cols-3">
                                            {inSection.map((guide) => (
                                                <VideoCard key={guide.key} guide={guide} />
                                            ))}
                                        </div>
                                    </div>
                                ) : (
                                    <Card className="gap-0 py-0">
                                        <ul lang={locale} className="flex flex-col divide-y">
                                            {inSection.map((guide) => (
                                                <DocumentRow key={guide.key} guide={guide} />
                                            ))}
                                        </ul>
                                    </Card>
                                )}
                            </div>
                        )
                    );
                })
            )}
        </section>
    );
}

/**
 * The help centre: the video of the whole app beside the team's contacts,
 * the ways to write to the team, the user's tickets, and the video and document of every page.
 */
export default function HelpIndex({ guides, tickets, contact }) {
    const { t } = useTranslation();
    const title = t('help.title');
    const start = guides.find((guide) => guide.key === GETTING_STARTED);

    return (
        <DashboardLayout>
            <Head title={title} />
            <PageHeader breadcrumbs={[{ label: title }]} title={title} description={t('help.description')} />
            <FlashMessages />

            <StartSection guide={start} contact={contact} />
            <ContactSection />
            {tickets.length > 0 && <MyTickets tickets={tickets} />}
            {guides.length > 0 && <Guides guides={guides} />}
        </DashboardLayout>
    );
}
