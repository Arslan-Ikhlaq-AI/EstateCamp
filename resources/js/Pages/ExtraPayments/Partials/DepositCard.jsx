import { SectionCard } from '@/Components/DetailCards';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { CalendarClockIcon, ShieldCheckIcon } from 'lucide-react';
import { useState } from 'react';
import { DEPOSIT_ACTION_ICONS, DEPOSIT_ACTIONS, ManageDialog, SettlementHistory } from './ManageDialog';
import StandingBadge from './StandingBadge';

/**
 * How many days ahead an agreement's end makes its held deposit stand out.
 */
const ENDING_SOON_DAYS = 60;

/**
 * Whether the deposit needs dealing with now: still held and its agreement
 * is over or ends within ENDING_SOON_DAYS.
 */
function isDueBack(deposit) {
    const agreement = deposit.agreement;

    if (deposit.status !== 'received' || deposit.remaining <= 0 || !agreement) {
        return false;
    }

    if (agreement.isOver) {
        return true;
    }

    if (!agreement.endsOn) {
        return false;
    }

    const daysLeft = (new Date(`${agreement.endsOn}T00:00:00`) - new Date()) / 86_400_000;

    return daysLeft <= ENDING_SOON_DAYS;
}

/**
 * What became of the deposit so far, by kind: given back, used for rent
 * and kept, with what is still held.
 */
function Breakdown({ deposit, currency }) {
    const { t, formatMoney } = useTranslation();
    const total = (type) => deposit.settlements.filter((settlement) => settlement.type === type).reduce((sum, settlement) => sum + settlement.amount, 0);
    const rows = [
        ['paid', total('paid')],
        ['rent', total('rent')],
        ['kept', total('kept')],
    ].filter(([, amount]) => amount > 0);

    return (
        <dl className="flex flex-col gap-1.5 text-sm">
            {rows.map(([type, amount]) => (
                <div key={type} className="flex items-baseline justify-between gap-3">
                    <dt className="text-muted-foreground">{t(`extraPayments.deposit.totals.${type}`)}</dt>
                    <dd className="tabular-nums">{formatMoney(amount, currency)}</dd>
                </div>
            ))}
            <div className="flex items-baseline justify-between gap-3 border-t pt-1.5">
                <dt className="font-medium">{t('extraPayments.deposit.figures.remaining')}</dt>
                <dd className={cn('font-semibold tabular-nums', deposit.remaining > 0 && 'text-primary')}>{formatMoney(deposit.remaining, currency)}</dd>
            </div>
        </dl>
    );
}

/**
 * The agreement's security deposit on its page: how much, how it came in,
 * what became of it with the proof, and, while it is held, buttons to give
 * it back, use it for the last payment or keep some. It stands out once the
 * agreement has ended or is about to.
 */
export default function DepositCard({ deposit, description, currency, tenant }) {
    const { t, formatDate, formatMoney } = useTranslation();
    const can = useCan();
    const [dialogAction, setDialogAction] = useState(null);
    const canSettle = can('deposits.settle');

    if (!deposit) {
        return (
            <SectionCard title={t('extraPayments.deposit.card.title')} icon={ShieldCheckIcon}>
                <p className="text-sm text-muted-foreground">{t('extraPayments.deposit.card.none')}</p>
            </SectionCard>
        );
    }

    const isHeld = deposit.status === 'received' && deposit.remaining > 0;
    const isDueNow = isDueBack(deposit);
    const agreement = deposit.agreement;
    const open = (value = 'give_back') => setDialogAction(value);

    return (
        <SectionCard
            title={t('extraPayments.deposit.card.title')}
            description={t('extraPayments.deposit.card.description')}
            icon={ShieldCheckIcon}
            className={cn(isDueNow && 'ring-2 ring-warning/50')}
            contentClassName="flex flex-col gap-4"
        >
            <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col">
                    <span className="text-2xl font-semibold tabular-nums">{formatMoney(deposit.amount, currency)}</span>
                    <span className="text-xs text-muted-foreground">
                        {deposit.receivedOn
                            ? t('extraPayments.manage.received', { date: formatDate(deposit.receivedOn), method: t(`leasing.methods.${deposit.method}`) })
                            : t('extraPayments.notReceived')}
                    </span>
                </div>
                <StandingBadge standing={deposit.standing} />
            </div>

            {isDueNow && (
                <Alert className="border-warning/40 bg-warning/10">
                    <CalendarClockIcon className="text-warning" />
                    <AlertDescription className="text-foreground">
                        {t(agreement.isOver ? 'extraPayments.deposit.card.endedAlert' : 'extraPayments.deposit.card.endingAlert', {
                            date: formatDate(agreement.endsOn),
                            amount: formatMoney(deposit.remaining, currency),
                        })}
                    </AlertDescription>
                </Alert>
            )}

            {deposit.status === 'received' && <Breakdown deposit={deposit} currency={currency} />}

            {canSettle && isHeld && (
                <div className="flex flex-col gap-2">
                    {DEPOSIT_ACTIONS.map((value) => {
                        const Icon = DEPOSIT_ACTION_ICONS[value];

                        return (
                            <Button key={value} variant={value === 'give_back' && isDueNow ? 'default' : 'outline'} className="justify-start" onClick={() => open(value)}>
                                <Icon data-icon="inline-start" />
                                {t(`extraPayments.deposit.actions.${value}`)}
                            </Button>
                        );
                    })}
                </div>
            )}

            {deposit.status === 'pending' && canSettle && (
                <Button variant="outline" onClick={() => open()}>
                    {t('extraPayments.receive.title')}
                </Button>
            )}
            {deposit.status === 'received' && deposit.remaining <= 0 && <p className="text-sm font-medium text-success">{t('extraPayments.deposit.closed')}</p>}
            {deposit.status === 'cancelled' && <p className="text-sm text-muted-foreground">{t('extraPayments.manage.cancelledNote')}</p>}

            {deposit.settlements.length > 0 && <SettlementHistory record={deposit} currency={currency} canSettle={canSettle} onDone={() => {}} />}

            <Button variant="ghost" size="sm" className="self-start" onClick={() => open()}>
                {t('extraPayments.deposit.card.details', { number: deposit.number })}
            </Button>

            {dialogAction !== null && (
                <ManageDialog record={deposit} description={description} currency={currency} paidTo={tenant} action={dialogAction} onClose={() => setDialogAction(null)} />
            )}
        </SectionCard>
    );
}
