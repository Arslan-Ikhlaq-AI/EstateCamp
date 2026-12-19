import PageHeader from '@/Components/PageHeader';
import DashboardLayout from '@/Layouts/DashboardLayout';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import { Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LOCALES, useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Head, Link, router } from '@inertiajs/react';
import axios from 'axios';
import { ArchiveRestoreIcon, CircleAlertIcon, CircleCheckIcon, FolderUpIcon, TriangleAlertIcon } from 'lucide-react';
import { useState } from 'react';
import CompanyMark from './Partials/CompanyMark';

/** The kinds of record in the order they are listed. */
const GROUPS = ['properties', 'units', 'clients', 'contracts', 'cheques', 'payments', 'invoices', 'expenses', 'maintenance', 'staff', 'salaries', 'extra_payments', 'vat', 'documents'];

/** Why the server may refuse a file, as it says it. */
const ERRORS = ['unreadable', 'no_backup', 'newer_version', 'damaged', 'busy'];

/** How often a part of the file is sent again before giving up. */
const TRIES = 3;

const total = (groups, outcome) => Object.values(groups).reduce((sum, counts) => sum + counts[outcome], 0);

function useMonthName() {
    const { locale } = useTranslation();

    return (month) => new Intl.DateTimeFormat(LOCALES[locale].intl, { month: 'long', year: 'numeric', numberingSystem: 'latn' }).format(new Date(`${month}-01T00:00:00`));
}

/** Sends a file in parts, as it can be larger than one upload may be. */
async function sendInParts(file, url, upload, partSize, onProgress) {
    for (let offset = 0; offset < file.size; offset += partSize) {
        for (let attempt = 1; ; attempt++) {
            const data = new FormData();
            data.append('upload', upload);
            data.append('offset', offset);
            data.append('part', file.slice(offset, offset + partSize), 'part');

            try {
                await axios.post(url, data);
                break;
            } catch (error) {
                if (attempt === TRIES) {
                    throw error;
                }
            }
        }

        onProgress(Math.min(100, Math.round(((offset + partSize) / file.size) * 100)));
    }
}

/** Where the month's ZIP is dropped or chosen. */
function FileDrop({ onFile }) {
    const { t } = useTranslation();
    const [isDragging, setIsDragging] = useState(false);

    const drop = (event) => {
        event.preventDefault();
        setIsDragging(false);

        if (event.dataTransfer.files[0]) {
            onFile(event.dataTransfer.files[0]);
        }
    };

    return (
        <label
            onDragOver={(event) => {
                event.preventDefault();
                setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={drop}
            className={cn(
                'flex min-h-56 cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-input px-6 text-center transition-colors hover:border-brand-cyan/60 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50',
                isDragging && 'border-brand-cyan bg-accent',
            )}
        >
            <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-2xl bg-brand-royal text-white dark:bg-brand-cyan dark:text-brand-navy">
                <FolderUpIcon className="size-5.5" />
            </span>
            <span className="font-semibold">{t('monthImport.choose')}</span>
            <span className="max-w-md text-sm text-muted-foreground">{t('monthImport.chooseHint')}</span>
            <input type="file" accept=".zip,application/zip" className="sr-only" onChange={(event) => event.target.files[0] && onFile(event.target.files[0])} />
        </label>
    );
}

/** How many records of each kind are added, brought up to date and already here. */
function Outcome({ result, stage }) {
    const { t, formatNumber } = useTranslation();
    const rows = GROUPS.filter((group) => result.groups[group]).map((group) => ({ key: group, ...result.groups[group] }));
    const number = (value) => (value === 0 ? '–' : formatNumber(value));

    return (
        <div className="overflow-x-auto rounded-xl ring-1 ring-foreground/10">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>{t('monthImport.columns.kind')}</TableHead>
                        <TableHead className="text-end">{t(`monthImport.columns.added.${stage}`)}</TableHead>
                        <TableHead className="text-end">{t(`monthImport.columns.updated.${stage}`)}</TableHead>
                        <TableHead className="text-end">{t('monthImport.columns.kept')}</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {rows.map((row) => (
                        <TableRow key={row.key}>
                            <TableCell className="font-medium">{t(`monthImport.groups.${row.key}`)}</TableCell>
                            <TableCell className={cn('text-end tabular-nums', row.added > 0 && 'font-semibold text-brand-ink')}>{number(row.added)}</TableCell>
                            <TableCell className={cn('text-end tabular-nums', row.updated > 0 && 'font-semibold text-brand-ink')}>{number(row.updated)}</TableCell>
                            <TableCell className="text-end text-muted-foreground tabular-nums">{number(row.kept)}</TableCell>
                        </TableRow>
                    ))}
                    <TableRow>
                        <TableCell className="font-medium">{t('monthImport.files')}</TableCell>
                        <TableCell className={cn('text-end tabular-nums', result.files > 0 && 'font-semibold text-brand-ink')}>{number(result.files)}</TableCell>
                        <TableCell className="text-end">–</TableCell>
                        <TableCell className="text-end">–</TableCell>
                    </TableRow>
                </TableBody>
            </Table>
        </div>
    );
}

/** What needs a look: records that cannot come in, and numbers that had to change. */
function Remarks({ result, stage }) {
    const { t } = useTranslation();

    return (
        <>
            {result.problemCount > 0 && (
                <Alert variant="destructive">
                    <CircleAlertIcon />
                    <AlertTitle>{t(`monthImport.problems.${stage}`, { count: result.problemCount })}</AlertTitle>
                    <AlertDescription>
                        <ul className="flex flex-col gap-0.5">
                            {result.problems.map((problem, index) => (
                                <li key={index}>
                                    {t(`monthImport.groups.${problem.group ?? 'other'}`)} · <span dir="auto">{problem.name}</span>: {t(`monthImport.reasons.${problem.reason}`)}
                                </li>
                            ))}
                        </ul>
                    </AlertDescription>
                </Alert>
            )}
            {result.filesLeftOut > 0 && (
                <Alert>
                    <TriangleAlertIcon />
                    <AlertDescription>{t('monthImport.filesLeftOut', { count: result.filesLeftOut })}</AlertDescription>
                </Alert>
            )}
            {result.renumbered.length > 0 && (
                <Alert>
                    <TriangleAlertIcon />
                    <AlertTitle>{t('monthImport.renumbered')}</AlertTitle>
                    <AlertDescription className="break-words">{result.renumbered.map((number) => number.to).join(', ')}</AlertDescription>
                </Alert>
            )}
        </>
    );
}

/** A box to tick with its words beside it. */
function Choice({ id, checked, onChange, children }) {
    return (
        <label htmlFor={id} className="flex cursor-pointer items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-medium ring-1 ring-foreground/10 transition-colors select-none hover:bg-muted/60">
            <Checkbox id={id} checked={checked} onCheckedChange={(value) => onChange(Boolean(value))} />
            {children}
        </label>
    );
}

/** The months put back into the company before. */
function History({ imports }) {
    const { t, formatDate } = useTranslation();
    const monthName = useMonthName();

    return (
        <Card className="gap-0 py-0">
            <CardHeader className="border-b py-4">
                <CardTitle>{t('monthImport.history.title')}</CardTitle>
                {imports.length === 0 && <CardDescription>{t('monthImport.history.empty')}</CardDescription>}
            </CardHeader>
            {imports.length > 0 && (
                <ul className="flex flex-col divide-y">
                    {imports.map((entry) => (
                        <li key={entry.id} className="flex flex-col gap-0.5 px-4 py-3 sm:px-6">
                            <span className="text-sm font-semibold">{monthName(entry.month)}</span>
                            <span className="text-[0.8125rem] text-muted-foreground tabular-nums">{t('monthImport.history.detail', entry)}</span>
                            <span className="text-xs text-muted-foreground">{t('monthImport.history.by', { date: formatDate(entry.on.slice(0, 10)), name: entry.by ?? '–' })}</span>
                        </li>
                    ))}
                </ul>
            )}
        </Card>
    );
}

/**
 * Puts a month the company downloaded back into it. Choosing the ZIP sends
 * and checks it, which says what would change; only then can it be imported.
 */
export default function MonthImport({ company, upload, partSize, imports }) {
    const { t } = useTranslation();
    const monthName = useMonthName();
    const [file, setFile] = useState(null);
    // idle, sending, checking, ready, importing or done.
    const [step, setStep] = useState('idle');
    const [progress, setProgress] = useState(0);
    const [result, setResult] = useState(null);
    const [error, setError] = useState(null);
    const [isConfirmed, setIsConfirmed] = useState(false);
    const [bringsBack, setBringsBack] = useState(false);
    const isBusy = ['sending', 'checking', 'importing'].includes(step);

    const fail = (reason, fallback, nextStep) => {
        const code = reason.response?.data?.errors?.upload?.[0];

        setError(ERRORS.includes(code) ? code : fallback);
        setStep(nextStep);
    };

    const choose = async (chosen) => {
        setFile(chosen);
        setError(null);
        setResult(null);
        setIsConfirmed(false);
        setBringsBack(false);
        setProgress(0);
        setStep('sending');

        try {
            await sendInParts(chosen, route('admin.companies.import.parts', company.id), upload, partSize, setProgress);
        } catch (reason) {
            return fail(reason, 'sending', 'idle');
        }

        setStep('checking');

        try {
            const { data } = await axios.post(route('admin.companies.import.check', company.id), { upload });

            setResult(data);
            setStep('ready');
        } catch (reason) {
            fail(reason, 'failed', 'idle');
        }
    };

    const importMonth = async () => {
        setError(null);
        setStep('importing');

        try {
            const { data } = await axios.post(route('admin.companies.import.store', company.id), { upload, file_name: file.name, bring_back_removed: bringsBack });

            setResult(data);
            setStep('done');
            router.reload({ only: ['imports', 'upload'] });
        } catch (reason) {
            fail(reason, 'failed', 'ready');
        }
    };

    const restart = () => {
        setStep('idle');
        setResult(null);
        setError(null);
    };

    const stage = step === 'done' ? 'done' : 'check';
    const removed = result ? total(result.groups, 'removed') : 0;
    const hasNothing = result !== null && total(result.groups, 'added') + total(result.groups, 'updated') + result.files === 0;

    return (
        <DashboardLayout>
            <Head title={t('monthImport.title')} />

            <PageHeader
                breadcrumbs={[
                    { label: t('nav.platform') },
                    { label: t('permissions.companies.title'), href: route('admin.companies.index') },
                    { label: company.name, href: route('admin.companies.edit', company.id) },
                    { label: t('monthImport.title') },
                ]}
                title={t('monthImport.title')}
                description={t('monthImport.description', { name: company.name })}
            />

            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
                <Card className="gap-0 py-0">
                    <CardHeader className="border-b py-4">
                        <div className="flex items-center gap-3">
                            <CompanyMark company={company} />
                            <div className="flex min-w-0 flex-col">
                                <CardTitle dir="auto" className="truncate">
                                    {company.name}
                                </CardTitle>
                                <CardDescription className="truncate">{file && step !== 'idle' ? file.name : (company.email ?? company.slug)}</CardDescription>
                            </div>
                        </div>
                    </CardHeader>

                    <div className="flex flex-col gap-4 p-4 sm:p-6">
                        {error && (
                            <Alert variant="destructive">
                                <CircleAlertIcon />
                                <AlertDescription>{t(`monthImport.errors.${error}`)}</AlertDescription>
                            </Alert>
                        )}

                        {step === 'idle' && <FileDrop onFile={choose} />}

                        {isBusy && (
                            <div role="status" className="flex min-h-40 flex-col items-center justify-center gap-3 text-center">
                                <Spinner className="size-6" />
                                <span className="font-semibold">{t(`monthImport.${step}`)}</span>
                                {step === 'sending' ? <Progress value={progress} aria-label={t('monthImport.sending')} className="w-full max-w-sm" /> : <span className="text-sm text-muted-foreground">{t('monthImport.wait')}</span>}
                            </div>
                        )}

                        {result && (step === 'ready' || step === 'done') && (
                            <>
                                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                                    <div className="flex flex-col gap-1">
                                        <h2 className="flex items-center gap-2 text-lg font-bold text-heading">
                                            {step === 'done' && <CircleCheckIcon className="size-5 text-success" />}
                                            {t(`monthImport.${step}`, { month: monthName(result.month) })}
                                        </h2>
                                        <p className="text-sm text-muted-foreground">{hasNothing && step === 'ready' ? t('monthImport.nothing') : t('monthImport.rules')}</p>
                                    </div>
                                    <div className="flex shrink-0 flex-wrap gap-2.5">
                                        <Button variant="outline" onClick={restart}>
                                            {t(step === 'done' ? 'monthImport.another' : 'monthImport.change')}
                                        </Button>
                                        {step === 'done' ? (
                                            <Button nativeButton={false} render={<Link href={route('admin.companies.edit', company.id)} />}>
                                                {t('monthImport.back')}
                                            </Button>
                                        ) : (
                                            <Button disabled={(hasNothing && !bringsBack) || (result.isOtherCompany && !isConfirmed)} onClick={importMonth}>
                                                <ArchiveRestoreIcon data-icon="inline-start" />
                                                {t('monthImport.submit', { month: monthName(result.month) })}
                                            </Button>
                                        )}
                                    </div>
                                </div>

                                {result.isOtherCompany && step === 'ready' && (
                                    <Alert variant="destructive">
                                        <TriangleAlertIcon />
                                        <AlertTitle>{t('monthImport.otherCompany', { from: result.from, name: company.name })}</AlertTitle>
                                        <AlertDescription>{t('monthImport.otherCompanyHint', { from: result.from, name: company.name })}</AlertDescription>
                                    </Alert>
                                )}

                                {step === 'ready' && result.isOtherCompany && (
                                    <Choice id="confirm-company" checked={isConfirmed} onChange={setIsConfirmed}>
                                        {t('monthImport.otherCompanyConfirm', { name: company.name })}
                                    </Choice>
                                )}
                                {removed > 0 &&
                                    (step === 'ready' ? (
                                        <Choice id="bring-back" checked={bringsBack} onChange={setBringsBack}>
                                            {t('monthImport.bringBack', { count: removed })}
                                        </Choice>
                                    ) : (
                                        <p className="text-sm text-muted-foreground">{t('monthImport.removed', { count: removed })}</p>
                                    ))}

                                <Outcome result={result} stage={stage} />
                                <Remarks result={result} stage={stage} />
                            </>
                        )}
                    </div>
                </Card>

                <History imports={imports} />
            </div>
        </DashboardLayout>
    );
}
