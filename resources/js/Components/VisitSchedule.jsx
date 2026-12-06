import ActionDialog from '@/Components/ActionDialog';
import { amcNavTitle, SERVICE_ICONS, VISIT_STATUS_ICONS, VisitStatusBadge } from '@/Components/AmcBadges';
import DataTable from '@/Components/DataTable';
import { SelectField, TextareaField, TextField } from '@/Components/FormFields';
import { InvoiceInput } from '@/Pages/Maintenance/Partials/CostFields';
import { Button } from '@/components/ui/button';
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList, useComboboxAnchor } from '@/components/ui/combobox';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroupAddon } from '@/components/ui/input-group';
import { todayIso } from '@/hooks/use-leasing-format';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Link, router, useForm } from '@inertiajs/react';
import { CalendarSyncIcon, CircleCheckIcon, ExternalLinkIcon, FileStackIcon, FileTextIcon, MoreHorizontalIcon, PlusIcon, Trash2Icon, WandSparklesIcon, XIcon } from 'lucide-react';
import { useState } from 'react';

/**
 * How far a visit still to happen is from today ("Today", "In 3 days",
 * "2 days overdue"); null once it is done, missed or cancelled.
 */
export function useVisitTiming() {
    const { t } = useTranslation();

    return (visit) => {
        if (!['scheduled', 'confirmed'].includes(visit.status)) {
            return null;
        }

        if (visit.daysAway < 0) {
            return t('amcs.schedule.timing.overdue', { count: -visit.daysAway });
        }

        if (visit.daysAway === 0) {
            return t('amcs.schedule.timing.today');
        }

        return visit.daysAway === 1 ? t('amcs.schedule.timing.tomorrow') : t('amcs.schedule.timing.inDays', { count: visit.daysAway });
    };
}

/**
 * A small red dot that blinks while a visit needs attention, for the eye
 * to find it in a list. Still for those who ask for less motion.
 */
export function AlertPulse({ className }) {
    return (
        <span aria-hidden="true" className={cn('relative flex size-2.5 shrink-0', className)}>
            <span className="absolute inline-flex size-full rounded-full bg-destructive opacity-75 motion-safe:animate-ping" />
            <span className="relative inline-flex size-2.5 rounded-full bg-destructive" />
        </span>
    );
}

/**
 * The visit's day and time, and how far it is from today.
 */
function VisitWhen({ visit }) {
    const { t, formatDate } = useTranslation();
    const timing = useVisitTiming()(visit);

    return (
        <div className="flex items-start gap-2.5">
            {visit.alert ? <AlertPulse className="mt-1.5" /> : <span aria-hidden="true" className="mt-1.5 size-2.5 shrink-0" />}
            <div className="flex flex-col">
                <span className="font-semibold whitespace-nowrap tabular-nums">
                    {formatDate(visit.scheduledOn)}
                    {visit.scheduledTime && <span className="font-normal text-muted-foreground"> · {visit.scheduledTime}</span>}
                </span>
                {timing && <span className={cn('text-xs', visit.alert ? 'font-semibold text-destructive' : 'text-muted-foreground')}>{timing}</span>}
                {visit.rescheduledFrom && <span className="text-xs text-muted-foreground">{t('amcs.schedule.movedFrom', { date: formatDate(visit.rescheduledFrom) })}</span>}
            </div>
        </div>
    );
}

/**
 * How far a schedule has got, as one bar split into the visits done,
 * overdue, still to come and missed, with each part counted under it.
 * `progress` is MaintenanceVisitController::progress().
 */
export function VisitProgress({ progress, className }) {
    const { t, formatNumber } = useTranslation();
    const parts = [
        { key: 'done', count: progress.done, bar: 'bg-success', dot: 'bg-success' },
        { key: 'overdue', count: progress.overdue, bar: 'bg-destructive', dot: 'bg-destructive' },
        { key: 'toDo', count: progress.open - progress.overdue, bar: 'bg-brand-cyan', dot: 'bg-brand-cyan' },
        { key: 'missed', count: progress.missed, bar: 'bg-warning', dot: 'bg-warning' },
    ];

    return (
        <div className={cn('flex flex-col gap-2', className)}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <span className="text-sm font-semibold tabular-nums">{t('amcs.schedule.progress.summary', { done: progress.done, total: progress.total })}</span>
                <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {parts
                        .filter((part) => part.count > 0)
                        .map((part) => (
                            <li key={part.key} className="flex items-center gap-1.5">
                                <span aria-hidden="true" className={cn('size-2 rounded-full', part.dot)} />
                                {t(`amcs.schedule.progress.${part.key}`)}
                                <span className="font-semibold text-foreground tabular-nums">{formatNumber(part.count)}</span>
                            </li>
                        ))}
                </ul>
            </div>
            <div
                role="img"
                aria-label={`${t('amcs.schedule.progress.label')}: ${t('amcs.schedule.progress.summary', { done: progress.done, total: progress.total })}`}
                className="flex h-2 w-full overflow-hidden rounded-full bg-muted"
            >
                {progress.total > 0 &&
                    parts
                        .filter((part) => part.count > 0)
                        .map((part) => <span key={part.key} className={cn('h-full', part.bar)} style={{ width: `${(part.count / progress.total) * 100}%` }} />)}
            </div>
        </div>
    );
}

/**
 * What was recorded when the visit was done: the day, who came and the
 * service report. A visit not done yet says so, with a button to mark it
 * done once its day has come.
 */
function VisitRecord({ visit, onMarkDone }) {
    const { t, formatDate } = useTranslation();

    if (visit.status !== 'done') {
        const isOpen = ['scheduled', 'confirmed'].includes(visit.status);
        const canMarkDone = isOpen && visit.daysAway <= 0 && visit.actions.includes('done');

        return (
            <div className="flex max-w-60 flex-col items-start gap-1">
                {isOpen && <span className="text-xs text-muted-foreground">{t('amcs.schedule.notDone')}</span>}
                {visit.notes && (
                    <span dir="auto" className="line-clamp-2 text-xs text-muted-foreground">
                        {visit.notes}
                    </span>
                )}
                {!isOpen && !visit.notes && <span className="text-muted-foreground">—</span>}
                {canMarkDone && (
                    <Button type="button" variant="outline" size="xs" onClick={onMarkDone}>
                        <CircleCheckIcon data-icon="inline-start" className="text-success" />
                        {t('amcs.schedule.markDone')}
                    </Button>
                )}
            </div>
        );
    }

    return (
        <div className="flex max-w-60 flex-col text-sm">
            <span className="tabular-nums">{t('amcs.schedule.doneOn', { date: formatDate(visit.completedOn) })}</span>
            {(visit.technician || visit.reportNumber) && (
                <span dir="auto" className="truncate text-xs text-muted-foreground">
                    {[visit.technician, visit.reportNumber && t('amcs.schedule.report', { number: visit.reportNumber })].filter(Boolean).join(' · ')}
                </span>
            )}
            {visit.report && (
                <a href={visit.report.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-brand-ink underline-offset-4 hover:underline">
                    <FileTextIcon className="size-3.5" />
                    {t('amcs.schedule.viewReport')}
                </a>
            )}
        </div>
    );
}

function VisitActions({ visit, showContract, onOpen }) {
    const { t, formatDate } = useTranslation();
    const label = t('amcs.schedule.actions.menu', { date: formatDate(visit.scheduledOn) });
    const forward = ['done', 'confirmed', 'missed', 'scheduled'].filter((status) => visit.actions.includes(status));

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                render={
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={label}
                        className="text-muted-foreground hover:text-foreground data-popup-open:bg-muted data-popup-open:text-foreground"
                    />
                }
            >
                <MoreHorizontalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuGroup>
                    <DropdownMenuLabel className="truncate">{label}</DropdownMenuLabel>
                    {forward.map((status) => {
                        const Icon = VISIT_STATUS_ICONS[status];

                        return (
                            <DropdownMenuItem key={status} onClick={() => onOpen('status', status)}>
                                <Icon />
                                {t(`amcs.schedule.actions.${status}`)}
                            </DropdownMenuItem>
                        );
                    })}
                    {visit.canReschedule && (
                        <DropdownMenuItem onClick={() => onOpen('reschedule')}>
                            <CalendarSyncIcon />
                            {t('amcs.schedule.actions.reschedule')}
                        </DropdownMenuItem>
                    )}
                    {visit.report && (
                        <DropdownMenuItem render={<a href={visit.report.url} target="_blank" rel="noreferrer" />}>
                            <FileTextIcon />
                            {t('amcs.schedule.viewReport')}
                        </DropdownMenuItem>
                    )}
                    {showContract && (
                        <DropdownMenuItem render={<Link href={visit.contract.url} />}>
                            <ExternalLinkIcon />
                            {t('amcs.schedule.actions.openContract', { number: visit.contract.number })}
                        </DropdownMenuItem>
                    )}
                </DropdownMenuGroup>
                {(visit.actions.includes('cancelled') || visit.canDelete) && (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuGroup>
                            {visit.actions.includes('cancelled') && (
                                <DropdownMenuItem variant="destructive" onClick={() => onOpen('status', 'cancelled')}>
                                    <VISIT_STATUS_ICONS.cancelled />
                                    {t('amcs.schedule.actions.cancelled')}
                                </DropdownMenuItem>
                            )}
                            {visit.canDelete && (
                                <DropdownMenuItem variant="destructive" onClick={() => onOpen('remove')}>
                                    <Trash2Icon />
                                    {t('amcs.schedule.actions.remove')}
                                </DropdownMenuItem>
                            )}
                        </DropdownMenuGroup>
                    </>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/**
 * Move a visit to another status: confirmed, done (with the day, who came
 * and the service report), missed, cancelled or back on the schedule.
 */
export function VisitStatusDialog({ visit, status, open, onOpenChange }) {
    const { t, formatDate } = useTranslation();
    const today = todayIso();
    const form = useForm({
        status: status ?? visit.actions[0],
        completed_on: visit.scheduledOn < today ? visit.scheduledOn : today,
        technician_name: visit.technician ?? '',
        report_number: visit.reportNumber ?? '',
        report: null,
        notes: visit.notes ?? '',
    });
    const { data, setData, errors, processing } = form;
    const isDone = data.status === 'done';

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('amcs.visitDialog.statusTitle', { date: formatDate(visit.scheduledOn) })}
            description={visit.contract ? `${visit.contract.property?.name ?? visit.contract.number} · ${visit.contract.vendor}` : undefined}
            submitLabel={t('amcs.visitDialog.save')}
            destructive={data.status === 'cancelled'}
            processing={processing}
            onSubmit={() => form.post(route('amc-visits.status', visit.id), { preserveScroll: true, forceFormData: true, onSuccess: () => onOpenChange(false) })}
        >
            <FieldGroup className="grid gap-4">
                <SelectField
                    id="visit-status"
                    label={t('amcs.visitDialog.status')}
                    value={data.status}
                    onChange={(value) => setData('status', value)}
                    items={visit.actions.map((action) => ({ value: action, label: t(`amcs.visitStatuses.${action}`) }))}
                    error={errors.status}
                    description={t(`amcs.visitDialog.effects.${data.status}`)}
                />
                {isDone && (
                    <>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <TextField
                                id="visit-completed-on"
                                type="date"
                                max={today}
                                label={t('amcs.visitDialog.completedOn')}
                                value={data.completed_on}
                                onChange={(value) => setData('completed_on', value)}
                                error={errors.completed_on}
                            />
                            <TextField
                                id="visit-report-number"
                                label={t('amcs.visitDialog.reportNumber')}
                                value={data.report_number}
                                onChange={(value) => setData('report_number', value)}
                                error={errors.report_number}
                                optional
                            />
                        </div>
                        <TextField
                            id="visit-technician"
                            label={t('amcs.visitDialog.technician')}
                            value={data.technician_name}
                            onChange={(value) => setData('technician_name', value)}
                            error={errors.technician_name}
                            dir="auto"
                            optional
                        />
                        <InvoiceInput
                            id="visit-report"
                            label={t('amcs.visitDialog.report')}
                            addText={t('amcs.visitDialog.addReport')}
                            viewText={t('amcs.schedule.viewReport')}
                            file={data.report}
                            url={visit.report?.url}
                            name={visit.report?.name}
                            onFile={(file) => setData('report', file)}
                            onRemove={() => setData('report', null)}
                            error={errors.report}
                        />
                    </>
                )}
                <TextareaField
                    id="visit-notes"
                    label={t('amcs.visitDialog.notes')}
                    value={data.notes}
                    onChange={(value) => setData('notes', value)}
                    error={errors.notes}
                    optional
                    rows={2}
                />
            </FieldGroup>
        </ActionDialog>
    );
}

/**
 * Move a visit to another day and time, such as when the contractor asks to come later.
 */
function VisitRescheduleDialog({ visit, open, onOpenChange }) {
    const { t, formatDate } = useTranslation();
    const form = useForm({ scheduled_on: visit.scheduledOn, scheduled_time: visit.scheduledTime ?? '', notes: visit.notes ?? '' });
    const { data, setData, errors, processing } = form;

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('amcs.visitDialog.rescheduleTitle', { date: formatDate(visit.scheduledOn) })}
            submitLabel={t('amcs.visitDialog.reschedule')}
            processing={processing}
            onSubmit={() => form.put(route('amc-visits.reschedule', visit.id), { preserveScroll: true, onSuccess: () => onOpenChange(false) })}
        >
            <FieldGroup className="grid gap-4">
                <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                        id="visit-new-date"
                        type="date"
                        label={t('amcs.visitDialog.newDate')}
                        value={data.scheduled_on}
                        onChange={(value) => setData('scheduled_on', value)}
                        error={errors.scheduled_on}
                    />
                    <TextField
                        id="visit-new-time"
                        type="time"
                        label={t('amcs.visitDialog.time')}
                        value={data.scheduled_time}
                        onChange={(value) => setData('scheduled_time', value)}
                        error={errors.scheduled_time}
                        optional
                    />
                </div>
                <TextareaField
                    id="visit-reschedule-notes"
                    label={t('amcs.visitDialog.notes')}
                    value={data.notes}
                    onChange={(value) => setData('notes', value)}
                    error={errors.notes}
                    optional
                    rows={2}
                />
            </FieldGroup>
        </ActionDialog>
    );
}

function VisitRemoveDialog({ visit, open, onOpenChange }) {
    const { t, formatDate } = useTranslation();
    const [processing, setProcessing] = useState(false);

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('amcs.visitDialog.removeTitle', { date: formatDate(visit.scheduledOn) })}
            description={t('amcs.visitDialog.removeDescription')}
            submitLabel={t('amcs.visitDialog.remove')}
            destructive
            processing={processing}
            onSubmit={() =>
                router.delete(route('amc-visits.destroy', visit.id), {
                    preserveScroll: true,
                    onStart: () => setProcessing(true),
                    onFinish: () => setProcessing(false),
                    onSuccess: () => onOpenChange(false),
                })
            }
        />
    );
}

const emptyRow = () => ({ scheduled_on: '', scheduled_time: '' });

/**
 * A field to type the contract into, for adding visits from the list
 * across contracts: each shown with its contractor, property and kind,
 * and when it has ended or was cancelled.
 *
 * @param {{ contracts: Array<{ id: number, number: string, service: string, vendor: string, property: ?string, state: string, endDate: string }>, value: ?number, onChange: (value: ?number) => void, invalid?: boolean }} props
 */
function ContractPicker({ contracts, value, onChange, invalid = false }) {
    const { t, formatDate } = useTranslation();
    const anchor = useComboboxAnchor();
    const chosen = contracts.find((contract) => contract.id === value) ?? null;
    const ChosenIcon = chosen ? SERVICE_ICONS[chosen.service] : FileStackIcon;
    const describe = (contract) => [contract.property, t(amcNavTitle(contract.service))].filter(Boolean).join(' · ');
    const closedNote = (contract) =>
        ({ expired: t('amcs.endedOn', { date: formatDate(contract.endDate) }), cancelled: t('amcs.states.cancelled') })[contract.state] ?? null;

    return (
        <Combobox
            items={contracts}
            value={chosen}
            onValueChange={(contract) => onChange(contract?.id ?? null)}
            itemToStringLabel={(contract) => `${contract.number} · ${contract.vendor}`}
            isItemEqualToValue={(contract, chosenContract) => contract.id === chosenContract.id}
            filter={(contract, query) => `${contract.number} ${contract.vendor} ${describe(contract)}`.toLowerCase().includes(query.trim().toLowerCase())}
            autoHighlight
        >
            <div ref={anchor} className="w-full">
                <ComboboxInput
                    id="visits-contract"
                    placeholder={t('amcs.visitDialog.contractSearch')}
                    className="w-full"
                    aria-invalid={invalid}
                    onClick={(event) => event.currentTarget.select()}
                >
                    <InputGroupAddon>
                        <ChosenIcon />
                    </InputGroupAddon>
                </ComboboxInput>
            </div>
            <ComboboxContent anchor={anchor}>
                <ComboboxEmpty>{t('amcs.visitDialog.contractEmpty')}</ComboboxEmpty>
                <ComboboxList>
                    {(contract) => {
                        const Icon = SERVICE_ICONS[contract.service];
                        const note = closedNote(contract);

                        return (
                            <ComboboxItem key={contract.id} value={contract} className="items-start py-2">
                                <Icon className="mt-0.5 text-brand-ink" />
                                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                                    <span className="truncate font-medium">
                                        {contract.number}
                                        <span className="font-normal text-muted-foreground" dir="auto">
                                            {' · '}
                                            {contract.vendor}
                                        </span>
                                    </span>
                                    <span className="truncate text-xs text-muted-foreground" dir="auto">
                                        {describe(contract)}
                                        {note && <span className="text-warning">{` · ${note}`}</span>}
                                    </span>
                                </span>
                            </ComboboxItem>
                        );
                    }}
                </ComboboxList>
            </ComboboxContent>
        </Combobox>
    );
}

/**
 * Add the contractor's visit dates to a contract's schedule, typed in one
 * by one or filled at the agreed frequency (the dates still to come that
 * are not on the schedule yet) and then adjusted. Given `contracts`
 * instead of one `contract`, it first asks which of them the visits
 * belong to (each carrying its own `scheduled` dates), starting with
 * `initialContractId` when that is one of them.
 */
export function AddVisitsDialog({ contract: givenContract = null, scheduled: givenScheduled = [], contracts = [], initialContractId = null, open, onOpenChange }) {
    const { t, formatDate } = useTranslation();
    const form = useForm({ visits: [emptyRow()], notes: '' });
    const { data, setData, errors, processing } = form;
    const [chosenId, setChosenId] = useState(() => (contracts.some((option) => option.id === initialContractId) ? initialContractId : null));
    const contract = givenContract ?? contracts.find((option) => option.id === chosenId) ?? null;
    const scheduled = givenContract ? givenScheduled : (contract?.scheduled ?? []);
    const today = todayIso();
    const suggested = contract ? contract.suggestedVisits.filter((date) => date >= today && !scheduled.includes(date)) : [];
    const filled = data.visits.filter((row) => row.scheduled_on !== '');

    const patchRow = (index, patch) => setData('visits', data.visits.map((row, position) => (position === index ? { ...row, ...patch } : row)));
    const removeRow = (index) => setData('visits', data.visits.length === 1 ? [emptyRow()] : data.visits.filter((row, position) => position !== index));
    const chooseContract = (id) => {
        setChosenId(id);
        // Dates typed for one contract may fall outside the next one's term.
        setData('visits', [emptyRow()]);
        form.clearErrors();
    };

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            className="sm:max-w-lg"
            title={t('amcs.visitDialog.addTitle')}
            description={
                contract
                    ? t('amcs.visitDialog.addDescription', { start: formatDate(contract.startDate), end: formatDate(contract.endDate) })
                    : t('amcs.visitDialog.pickDescription')
            }
            submitLabel={filled.length > 0 ? t('amcs.visitDialog.addSubmit', { count: filled.length }) : t('amcs.schedule.add')}
            processing={processing}
            onSubmit={() => {
                if (!contract) {
                    form.setError('contract', t('amcs.visitDialog.pickContract'));

                    return;
                }

                form.transform((values) => ({ ...values, visits: values.visits.filter((row) => row.scheduled_on !== '') }));
                form.post(route('amc-visits.store', contract.id), { preserveScroll: true, onSuccess: () => onOpenChange(false) });
            }}
        >
            {!givenContract && (
                <Field data-invalid={errors.contract ? true : undefined}>
                    <FieldLabel htmlFor="visits-contract">{t('amcs.visitDialog.contract')}</FieldLabel>
                    {contracts.length > 0 ? (
                        <ContractPicker contracts={contracts} value={chosenId} onChange={chooseContract} invalid={Boolean(errors.contract)} />
                    ) : (
                        <FieldDescription>{t('amcs.visitDialog.noContracts')}</FieldDescription>
                    )}
                    <FieldError>{errors.contract}</FieldError>
                </Field>
            )}

            {contract && (
                <>
                    {suggested.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-cyan/[0.06] px-3 py-2.5 ring-1 ring-brand-cyan/15">
                            <span className="text-[0.8125rem] text-muted-foreground">
                                {t('amcs.visitDialog.fillHint', { frequency: t(`amcs.visitFrequencies.${contract.visitFrequency}`), count: suggested.length })}
                            </span>
                            <Button type="button" variant="outline" size="sm" onClick={() => setData('visits', suggested.map((date) => ({ scheduled_on: date, scheduled_time: '' })))}>
                                <WandSparklesIcon data-icon="inline-start" />
                                {t('amcs.visitDialog.fill')}
                            </Button>
                        </div>
                    )}

                    {errors.visits && <p className="text-[0.8125rem] text-destructive">{errors.visits}</p>}

                    <ol className="flex max-h-[45vh] flex-col gap-2 overflow-y-auto pe-1">
                        {data.visits.map((row, index) => {
                            const error = errors[`visits.${index}.scheduled_on`] ?? errors[`visits.${index}.scheduled_time`];

                            return (
                                <li key={index} className="flex flex-col gap-1">
                                    <div className="flex items-center gap-2">
                                        <span className="w-6 shrink-0 text-end text-xs text-muted-foreground tabular-nums">{index + 1}</span>
                                        <Input
                                            type="date"
                                            aria-label={t('amcs.visitDialog.date', { number: index + 1 })}
                                            min={contract.startDate}
                                            max={contract.endDate}
                                            value={row.scheduled_on}
                                            onChange={(event) => patchRow(index, { scheduled_on: event.target.value })}
                                            aria-invalid={Boolean(error)}
                                            className="flex-1"
                                        />
                                        <Input
                                            type="time"
                                            aria-label={t('amcs.visitDialog.timeOf', { number: index + 1 })}
                                            value={row.scheduled_time}
                                            onChange={(event) => patchRow(index, { scheduled_time: event.target.value })}
                                            className="w-32"
                                        />
                                        <Button type="button" variant="ghost" size="icon-sm" onClick={() => removeRow(index)} aria-label={t('amcs.visitDialog.removeRow')}>
                                            <XIcon />
                                        </Button>
                                    </div>
                                    {error && <p className="ps-8 text-xs text-destructive">{error}</p>}
                                </li>
                            );
                        })}
                    </ol>

                    <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setData('visits', [...data.visits, emptyRow()])}>
                        <PlusIcon data-icon="inline-start" />
                        {t('amcs.visitDialog.addRow')}
                    </Button>

                    <TextareaField
                        id="visits-notes"
                        label={t('amcs.visitDialog.notes')}
                        description={t('amcs.visitDialog.notesHint')}
                        value={data.notes}
                        onChange={(value) => setData('notes', value)}
                        error={errors.notes}
                        optional
                        rows={2}
                    />
                </>
            )}
        </ActionDialog>
    );
}

/**
 * Contractors' visits as a table: when each falls (blinking red while it
 * needs attention), where it stands and what was recorded when it was
 * done, with a menu per visit to confirm it, mark it done, missed or
 * cancelled, move it or remove it. `showContract` adds the property,
 * contractor and kind of contract, for the list across contracts.
 */
export default function VisitSchedule({ visits: allVisits, showContract = false }) {
    const { t, formatDate } = useTranslation();
    const can = useCan();
    // Without leave to manage visits, each one is only read: no moves, rescheduling or removing.
    const visits = can('amc_visits.manage') ? allVisits : allVisits.map((visit) => ({ ...visit, actions: [], canReschedule: false, canDelete: false }));
    const [dialog, setDialog] = useState(null);
    const close = (open) => !open && setDialog(null);

    const columns = [
        { id: 'when', header: t('amcs.schedule.columns.when'), cell: (visit) => <VisitWhen visit={visit} /> },
        ...(showContract
            ? [
                  {
                      id: 'contract',
                      header: t('amcs.schedule.columns.contract'),
                      cell: (visit) => (
                          <div className="flex max-w-64 flex-col">
                              <Link href={visit.contract.url} dir="auto" className="truncate font-medium underline-offset-4 hover:text-brand-ink hover:underline">
                                  {visit.contract.property?.name ?? visit.contract.number}
                              </Link>
                              <span dir="auto" className="truncate text-xs text-muted-foreground">
                                  {t(amcNavTitle(visit.contract.service))} · {visit.contract.vendor}
                              </span>
                          </div>
                      ),
                  },
              ]
            : []),
        {
            id: 'status',
            header: t('amcs.schedule.columns.status'),
            cell: (visit) =>
                visit.actions.length > 0 ? (
                    <button
                        type="button"
                        onClick={() => setDialog({ type: 'status', visit })}
                        aria-label={t('amcs.visitDialog.statusTitle', { date: formatDate(visit.scheduledOn) })}
                        className="rounded-full transition hover:opacity-80 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                    >
                        <VisitStatusBadge status={visit.status} alert={visit.alert} />
                    </button>
                ) : (
                    <VisitStatusBadge status={visit.status} alert={visit.alert} />
                ),
        },
        { id: 'record', header: t('amcs.schedule.columns.done'), cell: (visit) => <VisitRecord visit={visit} onMarkDone={() => setDialog({ type: 'status', visit, status: 'done' })} /> },
    ];

    return (
        <>
            <DataTable
                columns={columns}
                rows={visits}
                actions={(visit) => <VisitActions visit={visit} showContract={showContract} onOpen={(type, status) => setDialog({ type, visit, status })} />}
            />

            {dialog?.type === 'status' && (
                <VisitStatusDialog key={`${dialog.visit.id}-${dialog.status ?? 'any'}`} visit={dialog.visit} status={dialog.status} open onOpenChange={close} />
            )}
            {dialog?.type === 'reschedule' && <VisitRescheduleDialog key={dialog.visit.id} visit={dialog.visit} open onOpenChange={close} />}
            {dialog?.type === 'remove' && <VisitRemoveDialog key={dialog.visit.id} visit={dialog.visit} open onOpenChange={close} />}
        </>
    );
}
