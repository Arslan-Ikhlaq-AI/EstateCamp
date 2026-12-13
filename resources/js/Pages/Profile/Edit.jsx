import FlashMessages from '@/Components/FlashMessages';
import PageHeader from '@/Components/PageHeader';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head } from '@inertiajs/react';
import { Building2Icon, KeyRoundIcon, MonitorSmartphoneIcon, PaletteIcon, Trash2Icon, UserRoundIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import DeleteUserForm from './Partials/DeleteUserForm';
import DevicesCard from './Partials/DevicesCard';
import PreferencesCard from './Partials/PreferencesCard';
import ProfileHero from './Partials/ProfileHero';
import UpdatePasswordForm from './Partials/UpdatePasswordForm';
import UpdateProfileInformationForm from './Partials/UpdateProfileInformationForm';
import WorkspaceCard from './Partials/WorkspaceCard';

const SECTIONS = [
    { id: 'profile', icon: UserRoundIcon },
    { id: 'security', icon: KeyRoundIcon },
    { id: 'devices', icon: MonitorSmartphoneIcon },
    { id: 'preferences', icon: PaletteIcon },
    { id: 'workspace', icon: Building2Icon },
    { id: 'danger', icon: Trash2Icon, isDanger: true },
];

/**
 * The section being read: the last one whose top has passed under the
 * header, so the menu follows the page as it scrolls.
 */
function useSectionInView() {
    const [current, setCurrent] = useState(SECTIONS[0].id);

    useEffect(() => {
        const observer = new IntersectionObserver(
            (entries) => {
                const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);

                if (visible[0]) {
                    setCurrent(visible[0].target.id);
                }
            },
            { rootMargin: '-96px 0px -55% 0px' },
        );

        SECTIONS.forEach(({ id }) => {
            const element = document.getElementById(id);

            if (element) {
                observer.observe(element);
            }
        });

        return () => observer.disconnect();
    }, []);

    return [current, setCurrent];
}

/**
 * The list of sections: a column that stays in view on wide screens, a row
 * of chips that scrolls sideways on phones. The section in view is a soft
 * filled pill with a cyan icon.
 */
function SectionMenu({ current, onChoose }) {
    const { t } = useTranslation();

    return (
        <nav aria-label={t('settings.nav.label')} className="lg:sticky lg:top-24">
            <ul className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0 lg:pb-0">
                {SECTIONS.map(({ id, icon: Icon, isDanger }) => {
                    const isCurrent = current === id;

                    return (
                        <li key={id} className={cn(isDanger && 'lg:mt-3 lg:border-t lg:pt-3')}>
                            <a
                                href={`#${id}`}
                                onClick={() => onChoose(id)}
                                aria-current={isCurrent ? 'location' : undefined}
                                className={cn(
                                    'flex h-10 items-center gap-2.5 rounded-lg px-3 text-sm font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:bg-muted/70 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50',
                                    isCurrent && 'bg-muted text-foreground',
                                    isDanger && 'hover:text-destructive',
                                    isDanger && isCurrent && 'text-destructive',
                                )}
                            >
                                <Icon className={cn('size-4 shrink-0', isCurrent && (isDanger ? 'text-destructive' : 'text-brand-cyan'))} />
                                {t(`settings.nav.${id}`)}
                            </a>
                        </li>
                    );
                })}
            </ul>
        </nav>
    );
}

/**
 * One part of the settings, reachable from the menu, clear of the sticky
 * header when jumped to.
 */
function Section({ id, children }) {
    const { t } = useTranslation();

    return (
        <section id={id} aria-label={t(`settings.nav.${id}`)} className="scroll-mt-24">
            {children}
        </section>
    );
}

export default function Edit({ mustVerifyEmail, status, memberSince, sessions = [] }) {
    const { t } = useTranslation();
    const [current, setCurrent] = useSectionInView();

    return (
        <DashboardLayout>
            <Head title={t('settings.title')} />

            <PageHeader breadcrumbs={[{ label: t('settings.title') }]} title={t('settings.title')} description={t('settings.description')} />

            <FlashMessages errorKeys={[]} />

            <ProfileHero memberSince={memberSince} deviceCount={sessions.length} />

            <div className="grid items-start gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] xl:gap-10">
                <SectionMenu current={current} onChoose={setCurrent} />

                <div className="flex min-w-0 flex-col gap-6">
                    <Section id="profile">
                        <UpdateProfileInformationForm mustVerifyEmail={mustVerifyEmail} status={status} />
                    </Section>
                    <Section id="security">
                        <UpdatePasswordForm />
                    </Section>
                    <Section id="devices">
                        <DevicesCard sessions={sessions} />
                    </Section>
                    <Section id="preferences">
                        <PreferencesCard />
                    </Section>
                    <Section id="workspace">
                        <WorkspaceCard />
                    </Section>
                    <Section id="danger">
                        <DeleteUserForm />
                    </Section>
                </div>
            </div>
        </DashboardLayout>
    );
}
