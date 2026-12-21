import { SelectField, TextField } from '@/Components/FormFields';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { CalendarPlusIcon, MessagesSquareIcon } from 'lucide-react';

/** The plan's own fields on the company, as the form starts with them. */
export const planValues = (plan) => ({
    plan: plan.plan ?? '',
    billing_cycle: plan.billing_cycle ?? '',
    plan_price: plan.plan_price ?? '',
    plan_ends_on: plan.plan_ends_on ?? '',
    unit_limit: plan.unit_limit ?? '',
    user_limit: plan.user_limit ?? '',
    assistant_daily_questions: plan.assistant_daily_questions ?? '',
    has_team_chat: plan.has_team_chat,
});

/**
 * The company's plan and its own limits. Choosing a plan fills in what it
 * comes with, its pages too; every limit can then be changed for this
 * company alone, and an empty one is no limit.
 */
export default function PlanSettings({ plans, renewals, hasExpired, used, form }) {
    const { t, formatNumber } = useTranslation();
    const { data, setData, errors } = form;

    const priceOf = (key, cycle) => plans.find((plan) => plan.key === key)?.[cycle]?.now ?? '';

    const choosePlan = (key) => {
        const plan = plans.find((item) => item.key === key);
        const cycle = data.billing_cycle || 'monthly';

        setData((values) => ({
            ...values,
            plan: key,
            billing_cycle: cycle,
            plan_price: priceOf(key, cycle),
            plan_ends_on: values.plan_ends_on || renewals[cycle],
            unit_limit: plan.units ?? '',
            user_limit: plan.users ?? '',
            assistant_daily_questions: plan.aiQuestions,
            has_team_chat: plan.teamChat,
            disabled_features: plan.pagesOff,
        }));
    };

    const chooseCycle = (cycle) =>
        setData((values) => ({
            ...values,
            billing_cycle: cycle,
            plan_price: values.plan ? priceOf(values.plan, cycle) : values.plan_price,
            // A last day filled in from the other cycle and not saved yet follows the new one.
            plan_ends_on: Object.values(renewals).includes(values.plan_ends_on) ? renewals[cycle] : values.plan_ends_on,
        }));

    const limit = (field, hint) => ({
        id: field,
        type: 'number',
        inputMode: 'numeric',
        min: 1,
        value: data[field],
        onChange: (value) => setData(field, value),
        error: errors[field],
        placeholder: t('permissions.features.plan.noLimit'),
        description: hint,
    });

    return (
        <Card className="gap-0 py-0">
            <CardHeader className="border-b py-4">
                <CardTitle>{t('permissions.features.plan.title')}</CardTitle>
                <CardDescription>{t('permissions.features.plan.description')}</CardDescription>
            </CardHeader>
            <div className="grid gap-5 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3 lg:px-6">
                <SelectField
                    id="plan"
                    label={t('permissions.features.plan.plan')}
                    value={data.plan || null}
                    onChange={choosePlan}
                    items={plans.map((plan) => ({ value: plan.key, label: plan.name }))}
                    placeholder={t('permissions.features.plan.none')}
                    error={errors.plan}
                />
                <SelectField
                    id="billing_cycle"
                    label={t('permissions.features.plan.billing')}
                    value={data.billing_cycle || null}
                    onChange={chooseCycle}
                    items={['monthly', 'yearly'].map((cycle) => ({ value: cycle, label: t(`permissions.features.plan.cycles.${cycle}`) }))}
                    placeholder={t('permissions.features.plan.none')}
                    error={errors.billing_cycle}
                />
                <TextField
                    id="plan_price"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    label={t('permissions.features.plan.price')}
                    value={data.plan_price}
                    onChange={(value) => setData('plan_price', value)}
                    error={errors.plan_price}
                    description={t(data.billing_cycle === 'yearly' ? 'permissions.features.plan.priceYearly' : 'permissions.features.plan.priceMonthly')}
                />
                <div className="flex flex-col gap-3 rounded-xl bg-muted/50 p-4 sm:col-span-2 sm:flex-row sm:items-end lg:col-span-3">
                    <TextField
                        id="plan_ends_on"
                        type="date"
                        label={t('permissions.features.plan.endsOn')}
                        value={data.plan_ends_on}
                        onChange={(value) => setData('plan_ends_on', value)}
                        error={errors.plan_ends_on}
                        className="sm:max-w-56"
                    />
                    {['monthly', 'yearly'].map((cycle) => (
                        <Button key={cycle} type="button" variant="outline" onClick={() => setData('plan_ends_on', renewals[cycle])}>
                            <CalendarPlusIcon data-icon="inline-start" />
                            {t(`permissions.features.plan.add.${cycle}`)}
                        </Button>
                    ))}
                    <p className={cn('text-sm sm:self-center', hasExpired ? 'font-semibold text-destructive' : 'text-muted-foreground')}>
                        {t(hasExpired ? 'permissions.features.plan.expired' : 'permissions.features.plan.endsHint')}
                    </p>
                </div>
                <TextField {...limit('unit_limit', t('permissions.features.plan.has', { count: formatNumber(used.units) }))} label={t('permissions.features.plan.units')} />
                <TextField {...limit('user_limit', t('permissions.features.plan.has', { count: formatNumber(used.users) }))} label={t('permissions.features.plan.users')} />
                <TextField {...limit('assistant_daily_questions')} placeholder={t('permissions.features.plan.usual')} label={t('permissions.features.plan.questions')} />

                <label
                    htmlFor="has-team-chat"
                    className={cn(
                        'flex cursor-pointer items-center gap-3 rounded-xl px-3 py-3 text-sm ring-1 ring-foreground/10 transition-colors select-none hover:bg-muted/60 sm:col-span-2 lg:col-span-3',
                        data.has_team_chat ? 'bg-primary/[0.05] ring-primary/25' : 'text-muted-foreground',
                    )}
                >
                    <Checkbox id="has-team-chat" checked={data.has_team_chat} onCheckedChange={(checked) => setData('has_team_chat', Boolean(checked))} />
                    <MessagesSquareIcon className="size-4 shrink-0 text-muted-foreground" />
                    <span className="font-medium">{t('permissions.features.plan.teamChat')}</span>
                </label>
            </div>
        </Card>
    );
}
