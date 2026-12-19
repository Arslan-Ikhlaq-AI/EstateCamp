import FlashMessages from '@/Components/FlashMessages';
import { SelectField, TextField } from '@/Components/FormFields';
import { FormActions } from '@/Components/FormShell';
import PageHeader from '@/Components/PageHeader';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FieldError } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, useForm } from '@inertiajs/react';
import { CircleAlertIcon } from 'lucide-react';
import CompanyMark from './Partials/CompanyMark';

// Stands for "no backup" in the list, which needs a value for every choice.
const NONE = 'none';

function Panel({ title, description, children }) {
    return (
        <Card className="gap-0 py-0">
            <CardHeader className="border-b py-4">
                <CardTitle>{title}</CardTitle>
                <CardDescription>{description}</CardDescription>
            </CardHeader>
            <div className="flex flex-col gap-5 p-4 sm:p-5 lg:px-6">{children}</div>
        </Card>
    );
}

/** One AI to choose, or what to do first when its key is missing. */
function ProviderChoice({ provider, isChosen, onChoose }) {
    const { t } = useTranslation();

    return (
        <button
            type="button"
            role="radio"
            aria-checked={isChosen}
            disabled={!provider.hasKey}
            onClick={onChoose}
            className={cn(
                'flex flex-col items-start gap-2 rounded-xl p-4 text-start ring-1 ring-foreground/10 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                isChosen && 'bg-primary/[0.05] ring-2 ring-primary',
                provider.hasKey ? 'hover:bg-muted/60' : 'cursor-not-allowed bg-muted/30',
            )}
        >
            <span className="flex w-full items-center justify-between gap-2">
                <span className="font-semibold">{provider.name}</span>
                <Badge variant={provider.hasKey ? 'success' : 'secondary'}>{t(provider.hasKey ? 'assistant.settings.ready' : 'assistant.settings.noKey')}</Badge>
            </span>
            {!provider.hasKey && <span className="text-[0.8125rem] text-muted-foreground">{t('assistant.settings.addKey', { name: provider.keyName })}</span>}
        </button>
    );
}

/**
 * Which AI ECScout runs on and its backup, how many questions a company may
 * ask a month (or a limit of its own), and what was used this month. Only
 * the platform admin sees it. The AIs' keys are in .env, never here.
 */
export default function AssistantSettings({ settings, providers, usage, companies }) {
    const { t, formatNumber } = useTranslation();
    const form = useForm({ ...settings, companies: companies.map(({ id, limit }) => ({ id, limit: limit ?? '' })) });
    const { data, setData, errors, processing, isDirty } = form;
    const chosen = providers.find((provider) => provider.key === data.provider);
    const backups = providers.filter((provider) => provider.hasKey && provider.key !== data.provider);

    const choose = (provider) =>
        setData((current) => ({
            ...current,
            provider: provider.key,
            model: provider.models[0],
            backup_provider: current.backup_provider === provider.key ? null : current.backup_provider,
        }));

    const setLimit = (id, limit) => setData('companies', data.companies.map((company) => (company.id === id ? { id, limit } : company)));

    const submit = (event) => {
        event.preventDefault();
        form.put(route('admin.assistant.update'), { preserveScroll: true, onSuccess: () => form.setDefaults() });
    };

    return (
        <DashboardLayout>
            <Head title={t('assistant.settings.title')} />

            <form noValidate onSubmit={submit} className="flex flex-1 flex-col gap-6">
                <PageHeader
                    breadcrumbs={[{ label: t('nav.platform') }, { label: t('assistant.settings.title') }]}
                    title={t('assistant.settings.title')}
                    description={t('assistant.settings.description')}
                />

                <FlashMessages />

                <Panel title={t('assistant.settings.ai.title')} description={t('assistant.settings.ai.description')}>
                    <div role="radiogroup" aria-label={t('assistant.settings.ai.title')} className="grid gap-3 md:grid-cols-3">
                        {providers.map((provider) => (
                            <ProviderChoice key={provider.key} provider={provider} isChosen={provider.key === data.provider} onChoose={() => choose(provider)} />
                        ))}
                    </div>
                    <FieldError>{errors.provider}</FieldError>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <SelectField
                            id="model"
                            label={t('assistant.settings.model')}
                            value={data.model}
                            onChange={(model) => setData('model', model)}
                            items={[...new Set([...(data.provider === settings.provider ? [settings.model] : []), ...(chosen?.models ?? [])])].map((model) => ({ value: model, label: model }))}
                            error={errors.model}
                        />
                        <SelectField
                            id="backup_provider"
                            label={t('assistant.settings.backup')}
                            value={data.backup_provider ?? NONE}
                            onChange={(backup) => setData('backup_provider', backup === NONE ? null : backup)}
                            items={[{ value: NONE, label: t('assistant.settings.noBackup') }, ...backups.map((provider) => ({ value: provider.key, label: provider.name }))]}
                            description={t('assistant.settings.backupHint')}
                            error={errors.backup_provider}
                        />
                    </div>
                    {[data.provider, data.backup_provider].includes('gemini') && (
                        <Alert>
                            <CircleAlertIcon />
                            <AlertDescription>{t('assistant.settings.free')}</AlertDescription>
                        </Alert>
                    )}
                </Panel>

                <Panel title={t('assistant.settings.limits.title')} description={t('assistant.settings.limits.description')}>
                    <TextField
                        id="monthly_questions"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        label={t('assistant.settings.everyone')}
                        value={data.monthly_questions}
                        onChange={(value) => setData('monthly_questions', value)}
                        error={errors.monthly_questions}
                        className="sm:max-w-xs"
                    />
                    <ul className="flex flex-col divide-y rounded-xl border">
                        {companies.map((company, index) => (
                            <li key={company.id} className="flex items-center gap-3 p-3 sm:px-4">
                                <CompanyMark company={company} />
                                <span className="flex min-w-0 flex-1 flex-col">
                                    <span dir="auto" className="truncate text-sm font-medium">
                                        {company.name}
                                    </span>
                                    <span className="text-xs text-muted-foreground tabular-nums">
                                        {company.hasAssistant
                                            ? t('assistant.settings.asked', { asked: formatNumber(company.asked), allowed: formatNumber(company.allowed) })
                                            : t('assistant.settings.off')}
                                    </span>
                                </span>
                                <span className="flex w-28 shrink-0 flex-col gap-1">
                                    <Input
                                        type="number"
                                        inputMode="numeric"
                                        min={0}
                                        aria-label={t('assistant.settings.ownLimit', { name: company.name })}
                                        aria-invalid={Boolean(errors[`companies.${index}.limit`])}
                                        placeholder={String(data.monthly_questions)}
                                        value={data.companies[index].limit}
                                        onChange={(event) => setLimit(company.id, event.target.value)}
                                    />
                                    <FieldError>{errors[`companies.${index}.limit`]}</FieldError>
                                </span>
                            </li>
                        ))}
                    </ul>
                </Panel>

                <Panel title={t('assistant.settings.usage.title')} description={t('assistant.settings.usage.description')}>
                    {usage.length === 0 ? (
                        <p className="text-sm text-muted-foreground">{t('assistant.settings.usage.none')}</p>
                    ) : (
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>{t('assistant.settings.usage.model')}</TableHead>
                                    {['questions', 'input', 'output'].map((column) => (
                                        <TableHead key={column} className="text-end">
                                            {t(`assistant.settings.usage.${column}`)}
                                        </TableHead>
                                    ))}
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {usage.map((row) => (
                                    <TableRow key={row.model}>
                                        <TableCell className="font-medium">{row.model}</TableCell>
                                        {['questions', 'input', 'output'].map((column) => (
                                            <TableCell key={column} className="text-end tabular-nums">
                                                {formatNumber(row[column])}
                                            </TableCell>
                                        ))}
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    )}
                </Panel>

                <FormActions>
                    <span className="me-auto text-sm text-muted-foreground">{t(processing ? 'assistant.settings.checking' : isDirty ? 'assistant.settings.unsaved' : 'assistant.settings.saved')}</span>
                    <Button type="submit" variant="brand" disabled={processing || !isDirty}>
                        {processing && <Spinner data-icon="inline-start" />}
                        {t('assistant.settings.save')}
                    </Button>
                </FormActions>
            </form>
        </DashboardLayout>
    );
}
