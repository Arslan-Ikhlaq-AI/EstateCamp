import { ToneBadge } from '@/Components/LeasingBadges';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link } from '@inertiajs/react';
import { Building2Icon, CheckCheckIcon, FilePenLineIcon, HistoryIcon, KeyRoundIcon, MailIcon, MessageCircleIcon, ScrollTextIcon, SendIcon } from 'lucide-react';

/** Who a quotation goes to: a landlord, or a company. */
export const RECIPIENT_KINDS = ['landlord', 'company'];

export const KIND_ICONS = { landlord: KeyRoundIcon, company: Building2Icon };

const STATUS = {
    draft: { tone: 'muted', icon: FilePenLineIcon },
    sent: { tone: 'success', icon: SendIcon },
};

/**
 * Whether a quotation is still a draft or has been sent.
 */
export function QuotationStatusBadge({ status }) {
    const { t } = useTranslation();
    const { tone, icon } = STATUS[status] ?? STATUS.draft;

    return (
        <ToneBadge tone={tone} icon={icon}>
            {t(`quotations.status.${status}`)}
        </ToneBadge>
    );
}

/**
 * "Landlord" or "Company", with its icon, under the name of whoever a quotation is for.
 */
export function RecipientKindTag({ kind, className }) {
    const { t } = useTranslation();
    const Icon = KIND_ICONS[kind] ?? Building2Icon;

    return (
        <span className={cn('inline-flex items-center gap-1 text-xs text-muted-foreground', className)}>
            <Icon className="size-3.5" />
            {t(`quotations.kinds.${kind}`)}
        </span>
    );
}

/**
 * How a quotation went out: the WhatsApp number and the email address it was sent to.
 */
export function SentVia({ send, className }) {
    const { t } = useTranslation();

    return (
        <div className={cn('flex min-w-0 flex-col gap-0.5 text-sm', className)}>
            {send.byWhatsapp && (
                <span className="flex min-w-0 items-center gap-1.5">
                    <MessageCircleIcon aria-label={t('quotations.send.whatsapp')} className="size-4 shrink-0 text-emerald-600" />
                    <span dir="ltr" className="truncate tabular-nums">
                        {send.recipientPhone}
                    </span>
                    {send.whatsappSent && <CheckCheckIcon aria-label={t('quotations.send.delivered')} className="size-3.5 shrink-0 text-emerald-600" />}
                </span>
            )}
            {send.byEmail && (
                <span className="flex min-w-0 items-center gap-1.5">
                    <MailIcon aria-label={t('quotations.send.email')} className="size-4 shrink-0 text-brand-royal dark:text-brand-cyan" />
                    <span dir="ltr" className="truncate">
                        {send.recipientEmail}
                    </span>
                </span>
            )}
        </div>
    );
}

/**
 * The two lists of the quotations section: the quotations themselves, and everything that was sent.
 */
export function QuotationTabs({ current }) {
    const { t } = useTranslation();
    const tabs = [
        { key: 'quotations', routeName: 'quotations.index', icon: ScrollTextIcon },
        { key: 'history', routeName: 'quotations.history', icon: HistoryIcon },
    ];

    return (
        <nav aria-label={t('quotations.tabs.label')} className="flex w-fit gap-1 rounded-full bg-white p-1 shadow-(--card-shadow) ring-1 ring-slate-200 dark:bg-card dark:ring-border">
            {tabs.map(({ key, routeName, icon: Icon }) => (
                <Link
                    key={key}
                    href={route(routeName)}
                    aria-current={current === key ? 'page' : undefined}
                    className={cn(
                        'flex h-9 items-center gap-2 rounded-full px-4 text-sm font-semibold outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50',
                        current === key ? 'bg-brand-royal text-white' : 'text-slate-600 hover:bg-blue-50 hover:text-brand-royal dark:text-muted-foreground dark:hover:bg-muted',
                    )}
                >
                    <Icon className="size-4" />
                    {t(`quotations.tabs.${key}`)}
                </Link>
            ))}
        </nav>
    );
}
