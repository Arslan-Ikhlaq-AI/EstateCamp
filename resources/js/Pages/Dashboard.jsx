import DashboardLayout from '@/Layouts/DashboardLayout';
import {
    Empty,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from '@/components/ui/empty';
import { useTranslation } from '@/hooks/use-translation';
import { Head } from '@inertiajs/react';
import { Building2Icon } from 'lucide-react';
import AttentionBoard from './Dashboard/Partials/AttentionBoard';
import ChequesOverview from './Dashboard/Partials/ChequesOverview';
import Greeting from './Dashboard/Partials/Greeting';
import KpiCards from './Dashboard/Partials/KpiCards';
import { MonthDownloadButton, MonthDownloadPrompt } from './Dashboard/Partials/MonthDownload';
import RecentActivity from './Dashboard/Partials/RecentActivity';
import TopDebtors from './Dashboard/Partials/TopDebtors';
import { useAttention } from './Dashboard/Partials/use-attention';
import VisitAlerts from './Dashboard/Partials/VisitAlerts';

function NoCompany() {
    const { t } = useTranslation();

    return (
        <Empty className="border bg-card py-16 shadow-(--card-shadow)">
            <EmptyHeader>
                <EmptyMedia variant="icon">
                    <Building2Icon />
                </EmptyMedia>
                <EmptyTitle>{t('dashboard.noCompany.title')}</EmptyTitle>
                <EmptyDescription>{t('dashboard.noCompany.description')}</EmptyDescription>
            </EmptyHeader>
        </Empty>
    );
}

export default function Dashboard({ company, monthDownload, summary, rent, finance, cheques, attention, visitAlerts, activity }) {
    const { t } = useTranslation();
    const board = useAttention(attention);

    return (
        <DashboardLayout>
            <Head title={t('dashboard.title')} />

            {company === null ? (
                <NoCompany />
            ) : (
                <div className="flex flex-col gap-10 pt-2 lg:gap-14 lg:pt-6 [&_[data-slot=card]]:rounded-2xl [&_[data-slot=card]]:shadow-(--elevated-shadow) [&_[data-slot=card]:not([role=alert])]:ring-slate-900/[0.06] [&_[data-slot=card]]:lg:[--card-spacing:--spacing(5)] [&_a:hover>[data-slot=card]]:shadow-(--elevated-shadow-hover) [&_a:hover>[data-slot=card]]:ring-brand-blue/25 [&_[data-slot=card]]:transition-shadow [&_[data-slot=card]]:duration-300">
                    <Greeting summary={summary} attentionCount={board.total}>
                        {monthDownload && <MonthDownloadButton month={monthDownload.current} />}
                    </Greeting>

                    {monthDownload?.offered && <MonthDownloadPrompt month={monthDownload.offered} isLastDay={monthDownload.offered === monthDownload.current} />}

                    <VisitAlerts visits={visitAlerts} />

                    <KpiCards summary={summary} rent={rent} currency={company.currency} />

                    <AttentionBoard attention={board} currency={company.currency} />

                    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_25rem]">
                        <div className="flex min-w-0 flex-col gap-6">
                            {cheques && <ChequesOverview cheques={cheques} currency={company.currency} />}
                        </div>

                        <aside aria-label={t('dashboard.activity.title')} className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-1">
                            <RecentActivity activity={activity} currency={company.currency} />
                            {finance && <TopDebtors debtors={finance.topDebtors} currency={company.currency} />}
                        </aside>
                    </div>
                </div>
            )}
        </DashboardLayout>
    );
}
