import ActionDialog from '@/Components/ActionDialog';
import { amcRoute } from '@/Components/AmcBadges';
import { ChequePhotoInput } from '@/Components/ChequeScheduleFields';
import DataTable from '@/Components/DataTable';
import { MoneyField, SelectField, TextareaField, TextField } from '@/Components/FormFields';
import { CHEQUE_STAGE_ICONS, ChequeNamedStatusBadge, ChequeStatusBadge, shownChequeStatus, statusesFor, useChequeStatusName } from '@/Components/LeasingBadges';
import Money, { MoneyText } from '@/Components/Money';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { FieldGroup } from '@/components/ui/field';
import { todayIso } from '@/hooks/use-leasing-format';
import { useCan } from '@/hooks/use-can';
import { useTranslation } from '@/hooks/use-translation';
import { shrinkImage } from '@/lib/images';
import { cn } from '@/lib/utils';
import { Link, useForm } from '@inertiajs/react';
import {
    ArrowDownLeftIcon,
    BanknoteIcon,
    Building2Icon,
    ArrowRightIcon,
    ArrowRightLeftIcon,
    ArrowUpRightIcon,
    CircleCheckIcon,
    DownloadIcon,
    FileTextIcon,
    HistoryIcon,
    HandCoinsIcon,
    ImageIcon,
    LandmarkIcon,
    MoreHorizontalIcon,
    RefreshCwIcon,
    Undo2Icon,
    UserRoundCheckIcon,
    XIcon,
} from 'lucide-react';
import { useState } from 'react';

/**
 * The step that takes a cheque into each stage, as the server's Cheque::STAGE_ACTIONS.
 */
const STAGE_ACTIONS = { deposited: 'deposit', cleared: 'clear', bounced: 'bounce', returned: 'return', cancelled: 'cancel' };

/**
 * Whether a cheque can move to one of the company's statuses now: another
 * status of the stage it is in, or one of a stage its next step leads to.
 * The server checks the same.
 */
export function canMoveTo(cheque, status) {
    if (status.id === cheque.chequeStatus?.id) {
        return false;
    }

    return status.stage === cheque.status || cheque.actions.includes(STAGE_ACTIONS[status.stage]) || isCollectMove(cheque, status) || isBackMove(cheque, status);
}

/**
 * Whether moving a client's cheque to `status` puts it back an earlier
 * step, such as an approval made by mistake back to submitted.
 */
export function isBackMove(cheque, status) {
    return status.stage !== cheque.status && (cheque.backTo ?? []).includes(status.stage);
}

/**
 * Whether moving a client's cheque to `status` collects it: one not
 * collected yet goes to Collected by recording its number, bank, amount
 * and photos of both sides, one cheque at a time.
 */
export function isCollectMove(cheque, status) {
    return cheque.direction === 'received' && cheque.status === 'pending' && cheque.canEdit && status.stage === 'received';
}

/**
 * What moving a cheque into a status does, worded by the status's stage.
 */
function effectKey(cheque, status) {
    if (status.stage === cheque.status) {
        return 'same';
    }

    if (isCollectMove(cheque, status)) {
        return 'collect';
    }

    if (isBackMove(cheque, status)) {
        return ['cleared', 'bounced'].includes(cheque.status) ? 'backUndo' : 'back';
    }

    return status.stage === 'cleared' ? `cleared_${cheque.direction}` : status.stage;
}

/**
 * "No. 402601", or the cheque's place in the schedule ("#3", "Deposit")
 * before it has a number.
 */
export function useChequeLabel() {
    const { t } = useTranslation();

    return (cheque) =>
        cheque.chequeNumber
            ? t('leasing.cheques.number', { number: cheque.chequeNumber })
            : cheque.purpose === 'security_deposit'
              ? t('leasing.cheques.deposit')
              : `#${cheque.sequence}`;
}

/** The page of the agreement a cheque was written for. */
export function agreementHref(agreement) {
    switch (agreement.type) {
        case 'contract':
            return route('contracts.show', agreement.id);
        case 'room_rental':
            return route('rentals.show', agreement.id);
        case 'maintenance_contract':
            return route(amcRoute(agreement.service, 'show'), agreement.id);
        default:
            return route('head-leases.show', agreement.id);
    }
}

/**
 * Who a cheque is from or to: the client's or landlord's page, or for a
 * contractor (known by name only) their contract.
 */
function partyHref(cheque) {
    switch (cheque.party.type) {
        case 'client':
            return route('clients.show', cheque.party.id);
        case 'landlord':
            return route('landlords.show', cheque.party.id);
        default:
            return agreementHref(cheque.agreement);
    }
}

/**
 * The words for the date that best describes where a cheque stands, such
 * as "Cleared 3 Oct 2026", or null.
 */
function useStatusDateText() {
    const { t, formatDate } = useTranslation();

    return (cheque) => {
        if (cheque.status === 'cleared' && cheque.clearedOn) {
            return t('leasing.cheques.clearedOn', { date: formatDate(cheque.clearedOn) });
        }

        if (cheque.status === 'deposited' && cheque.depositedOn) {
            return t('leasing.cheques.depositedOn', { date: formatDate(cheque.depositedOn) });
        }

        if (cheque.status === 'bounced' && cheque.bouncedOn) {
            return [t('leasing.cheques.bouncedOn', { date: formatDate(cheque.bouncedOn) }), cheque.bounceReason].filter(Boolean).join(' · ');
        }

        const cancelledOn = shownChequeStatus(cheque.status) === 'cancelled' ? statusDateOf(cheque) : null;

        return cancelledOn ? t('leasing.cheques.cancelledOn', { date: formatDate(cancelledOn) }) : null;
    };
}

/**
 * The day a cheque got its status: submitted, approved, bounced or cancelled (its
 * latest change); null while it is pending.
 */
function statusDateOf(cheque) {
    switch (shownChequeStatus(cheque.status)) {
        case 'deposited':
            return cheque.depositedOn;
        case 'cleared':
            return cheque.clearedOn;
        case 'bounced':
            return cheque.bouncedOn;
        case 'cancelled':
            return cheque.history?.[0]?.changedOn ?? null;
        default:
            return null;
    }
}

/**
 * A cheque's history as its statuses show it: moves between steps that
 * all read as pending (in hand, at the bank) are left out.
 */
function shownHistory(cheque) {
    return (cheque.history ?? []).filter((update) => !update.previous || !update.status || shownChequeStatus(update.previous.stage) !== shownChequeStatus(update.status.stage));
}

/**
 * The date that best describes where a cheque stands, under its status.
 */
function StatusDate({ cheque }) {
    const text = useStatusDateText()(cheque);

    return text ? <span className="max-w-36 text-xs text-pretty text-muted-foreground">{text}</span> : null;
}

/**
 * A cheque's "…" menu: update its status, see its history and photo, or cancel it.
 */
function ChequeActions({ cheque, statuses, onOpen, canAct = true, size = 'icon-sm' }) {
    const { t } = useTranslation();
    const label = useChequeLabel()(cheque);
    const statusName = useChequeStatusName();
    const moves = statusesFor(cheque.direction, statuses).filter((status) => canMoveTo(cheque, status));
    const cancelling = moves.filter((status) => status.stage === 'cancelled');

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                render={
                    <Button
                        variant="ghost"
                        size={size}
                        aria-label={t('leasing.cheques.actions.menu', { label })}
                        className="text-muted-foreground hover:text-foreground data-popup-open:bg-muted data-popup-open:text-foreground"
                    />
                }
            >
                <MoreHorizontalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuGroup>
                    <DropdownMenuLabel className="truncate">{label}</DropdownMenuLabel>
                    {moves.length > 0 && (
                        <DropdownMenuItem onClick={() => onOpen('status')}>
                            <ArrowRightLeftIcon />
                            {t('leasing.cheques.actions.updateStatus')}
                        </DropdownMenuItem>
                    )}
                    {shownHistory(cheque).length > 0 && (
                        <DropdownMenuItem onClick={() => onOpen('history')}>
                            <HistoryIcon />
                            {t('leasing.cheques.actions.history')}
                        </DropdownMenuItem>
                    )}
                    {cheque.frontImageUrl && (
                        <DropdownMenuItem onClick={() => onOpen('photo')}>
                            <ImageIcon />
                            {t('leasing.cheques.actions.viewPhoto')}
                        </DropdownMenuItem>
                    )}
                    {cheque.settlement?.proofUrl && (
                        <DropdownMenuItem render={<a href={cheque.settlement.proofUrl} target="_blank" rel="noreferrer" />}>
                            <FileTextIcon />
                            {t('leasing.cheques.settleOtherwise.viewProof')}
                        </DropdownMenuItem>
                    )}
                </DropdownMenuGroup>
                {canAct && (cheque.canSettleOtherwise || cheque.settlement?.custody === 'office') && (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuGroup>
                            {cheque.canSettleOtherwise && (
                                <DropdownMenuItem onClick={() => onOpen('settleOtherwise')}>
                                    <BanknoteIcon />
                                    {t('leasing.cheques.settleOtherwise.button')}
                                </DropdownMenuItem>
                            )}
                            {cheque.settlement?.custody === 'office' && (
                                <DropdownMenuItem onClick={() => onOpen('handBack')}>
                                    <UserRoundCheckIcon />
                                    {t('leasing.cheques.handBack.button')}
                                </DropdownMenuItem>
                            )}
                        </DropdownMenuGroup>
                    </>
                )}
                {cancelling.length > 0 && (
                    <>
                        <DropdownMenuSeparator />
                        <DropdownMenuGroup>
                            {cancelling.map((status) => (
                                <DropdownMenuItem key={status.id} variant="destructive" onClick={() => onOpen('status', status.id)}>
                                    <CHEQUE_STAGE_ICONS.cancelled />
                                    {t('leasing.cheques.actions.moveTo', { status: statusName(status, cheque.direction) })}
                                </DropdownMenuItem>
                            ))}
                        </DropdownMenuGroup>
                    </>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

function ChequeDetailsDialog({ cheque, banks, currency, open, onOpenChange, collecting = false }) {
    const { t, formatDate } = useTranslation();
    const label = useChequeLabel()(cheque);
    const form = useForm({
        cheque_date: cheque.chequeDate,
        amount: cheque.amount,
        cheque_number: cheque.chequeNumber ?? '',
        bank_name: cheque.bankName ?? '',
        account_holder: cheque.accountHolder ?? '',
        notes: cheque.notes ?? '',
        front_image: null,
        back_image: null,
        remove_front_image: false,
        remove_back_image: false,
    });
    const { data, setData, errors, processing } = form;
    const bind = (field) => ({ id: `cheque-details-${field}`, value: data[field], onChange: (value) => setData(field, value), error: errors[field] });
    // A client's cheque given its number is collected: it needs photos of both sides.
    const isCollecting = collecting || (cheque.direction === 'received' && data.cheque_number.trim() !== '');

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t(collecting ? 'leasing.cheques.collect.title' : 'leasing.cheques.dialogs.detailsTitle', { label })}
            description={
                collecting
                    ? t('leasing.cheques.collect.description')
                    : <MoneyText currency={currency} text={(money) => t('leasing.cheques.dialogs.detailsDescription', { amount: money(cheque.amount), date: formatDate(cheque.chequeDate) })} />
            }
            submitLabel={t(collecting ? 'leasing.cheques.collect.submit' : 'leasing.cheques.dialogs.save')}
            processing={processing}
            className="max-h-[92dvh] overflow-y-auto sm:max-w-xl"
            onSubmit={() => {
                form.transform((values) => ({ ...values, _method: 'put' }));
                form.post(route('cheques.update', cheque.id), { forceFormData: true, preserveScroll: true, onSuccess: () => onOpenChange(false) });
            }}
        >
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <TextField {...bind('cheque_date')} type="date" label={t('leasing.cheques.fields.chequeDate')} />
                <MoneyField {...bind('amount')} label={t('leasing.cheques.fields.amount')} currency={currency} />
                <TextField {...bind('cheque_number')} label={t('leasing.cheques.fields.number')} inputClassName="font-mono" inputMode="numeric" required={isCollecting} />
                <TextField {...bind('bank_name')} label={t('leasing.cheques.fields.bank')} list="cheque-dialog-banks" required={isCollecting} />
                <TextField {...bind('account_holder')} label={t(`leasing.cheques.fields.holder.${cheque.direction}`)} optional className="sm:col-span-2" dir="auto" />
                <ChequePhotoInput
                    id="cheque-details-front"
                    label={t('leasing.cheques.fields.front')}
                    required={cheque.isDueNow || isCollecting}
                    file={data.front_image}
                    url={cheque.frontImageUrl}
                    removed={data.remove_front_image}
                    onFile={(file) => setData((current) => ({ ...current, front_image: file, remove_front_image: false }))}
                    onRemove={() => setData((current) => ({ ...current, front_image: null, remove_front_image: true }))}
                    error={errors.front_image}
                />
                <ChequePhotoInput
                    id="cheque-details-back"
                    label={t('leasing.cheques.fields.back')}
                    required={isCollecting}
                    file={data.back_image}
                    url={cheque.backImageUrl}
                    removed={data.remove_back_image}
                    onFile={(file) => setData((current) => ({ ...current, back_image: file, remove_back_image: false }))}
                    onRemove={() => setData((current) => ({ ...current, back_image: null, remove_back_image: true }))}
                    error={errors.back_image}
                />
                <TextareaField {...bind('notes')} label={t('leasing.common.notes')} optional rows={2} className="sm:col-span-2" />
            </FieldGroup>
            <datalist id="cheque-dialog-banks">
                {banks.map((bank) => (
                    <option key={bank} value={bank} />
                ))}
            </datalist>
        </ActionDialog>
    );
}

/**
 * A warning when a cheque goes to the bank before its date.
 */
function PostDatedNote({ children }) {
    return <p className="rounded-lg bg-warning/[0.08] px-3 py-2 text-[0.8125rem] text-warning ring-1 ring-warning/25">{children}</p>;
}

/**
 * The date, the bank's reason (when bouncing) and a note, shared by the
 * one-cheque and several-cheque status dialogs. `dateKey` words the date
 * for the step taken (deposited on, cleared on…), or `other`.
 */
function StatusMoveFields({ idPrefix, chosen, dateKey, data, setData, errors }) {
    const { t } = useTranslation();

    return (
        <>
            <TextField
                id={`${idPrefix}-date`}
                type="date"
                label={t(`leasing.cheques.statusDialog.date.${dateKey}`)}
                value={data.date}
                onChange={(value) => setData('date', value)}
                error={errors.date}
                max={todayIso()}
            />
            {chosen?.stage === 'bounced' && (
                <TextField
                    id={`${idPrefix}-reason`}
                    label={t('leasing.cheques.dialogs.reason')}
                    value={data.reason}
                    onChange={(value) => setData('reason', value)}
                    error={errors.reason}
                    placeholder={t('leasing.cheques.dialogs.reasonPlaceholder')}
                    optional
                />
            )}
            <TextareaField
                id={`${idPrefix}-note`}
                label={t('leasing.cheques.dialogs.note')}
                value={data.note}
                onChange={(value) => setData('note', value)}
                error={errors.note}
                optional
                rows={2}
            />
        </>
    );
}

/**
 * Move one cheque to another of the company's statuses, on a given day,
 * with a note. Says what the move does, such as recording the payment.
 */
function ChequeStatusDialog({ cheque, statuses, statusId, currency, open, onOpenChange, onCollect, nextOnly = false }) {
    const { t, formatDate } = useTranslation();
    const label = useChequeLabel()(cheque);
    const statusName = useChequeStatusName();
    const moves = statusesFor(cheque.direction, statuses).filter((status) => canMoveTo(cheque, status) && (cheque.direction !== 'issued' || status.stage !== cheque.status));
    // From the status column: only the cheque's next steps.
    // From the actions menu: a client's cheque lists every step, those it cannot jump to yet greyed out.
    const forward = moves.filter((status) => status.stage !== 'cancelled' && !isBackMove(cheque, status));
    const listed = nextOnly
        ? forward
        : cheque.direction === 'received'
          ? statuses.filter((status) => status.id !== cheque.chequeStatus?.id && status.directions?.includes('received') !== false)
          : moves;
    const nextStep = forward[0];
    const form = useForm({
        cheque_status_id: statusId ?? nextStep?.id ?? null,
        date: todayIso(),
        reason: '',
        note: '',
    });
    const { data, setData, errors, processing } = form;
    const chosen = moves.find((status) => status.id === data.cheque_status_id);
    const latest = shownHistory(cheque)[0];

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('leasing.cheques.statusDialog.title', { label })}
            description={
                <MoneyText
                    currency={currency}
                    text={(money) =>
                        [money(cheque.amount), cheque.chequeStatus && t('leasing.cheques.statusDialog.now', { status: statusName(cheque.chequeStatus, cheque.direction) })]
                            .filter(Boolean)
                            .join(' · ')
                    }
                />
            }
            submitLabel={t(chosen && isCollectMove(cheque, chosen) ? 'leasing.cheques.statusDialog.next' : 'leasing.cheques.statusDialog.submit')}
            destructive={['bounced', 'cancelled'].includes(chosen?.stage)}
            processing={processing}
            onSubmit={() =>
                chosen && isCollectMove(cheque, chosen)
                    ? onCollect()
                    : form.post(route('cheques.status', cheque.id), { preserveScroll: true, onSuccess: () => onOpenChange(false) })
            }
        >
            <FieldGroup className="grid gap-4">
                {errors.action && <p className="text-[0.8125rem] text-destructive">{errors.action}</p>}
                <SelectField
                    id="cheque-status-status"
                    label={t('leasing.cheques.statusDialog.status')}
                    placeholder={t('leasing.cheques.statusDialog.choose')}
                    value={data.cheque_status_id}
                    onChange={(value) => setData('cheque_status_id', value)}
                    items={listed.map((status) => {
                        const name = status.stage === 'pending' && cheque.direction === 'received' ? t('leasing.cheques.status.pending_received') : statusName(status, cheque.direction);

                        return {
                            value: status.id,
                            label: status.id === cheque.chequeStatus?.id ? t('leasing.cheques.statusDialog.current', { status: name }) : name,
                            disabled: !canMoveTo(cheque, status),
                        };
                    })}
                    error={errors.cheque_status_id}
                    description={chosen && t(`leasing.cheques.statusDialog.effects.${effectKey(cheque, chosen)}`)}
                />
                {!(chosen && isCollectMove(cheque, chosen)) && (
                    <StatusMoveFields
                        idPrefix="cheque-status"
                        chosen={chosen}
                        dateKey={chosen && chosen.stage !== cheque.status && !isBackMove(cheque, chosen) && STAGE_ACTIONS[chosen.stage] ? chosen.stage : 'other'}
                        data={data}
                        setData={setData}
                        errors={errors}
                    />
                )}
                {chosen?.stage === 'deposited' && data.date && data.date < cheque.chequeDate && (
                    <PostDatedNote>{t('leasing.cheques.dialogs.postDated', { date: formatDate(cheque.chequeDate) })}</PostDatedNote>
                )}
            </FieldGroup>
            {latest && (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <HistoryIcon className="size-3.5 shrink-0" />
                    {t(latest.by ? 'leasing.cheques.statusDialog.lastUpdateBy' : 'leasing.cheques.statusDialog.lastUpdate', {
                        status: latest.status ? statusName(latest.status, cheque.direction) : '',
                        date: formatDate(latest.changedOn),
                        name: latest.by,
                    })}
                </p>
            )}
        </ActionDialog>
    );
}

/**
 * Approve a cheque in one step, on a given day: its money moved, into the
 * company's account (recorded as the client's payment) or out of it.
 */
function ChequeSettleDialog({ cheque, currency, open, onOpenChange }) {
    const { t } = useTranslation();
    const label = useChequeLabel()(cheque);
    const form = useForm({ date: todayIso(), note: '' });
    const { data, setData, errors, processing } = form;

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t(cheque.direction === 'issued' ? 'leasing.cheques.settle.paidOutTitle' : 'leasing.cheques.settle.title', { label })}
            description={<MoneyText currency={currency} text={(money) => `${money(cheque.amount)} · ${t(`leasing.cheques.settle.description.${cheque.direction}`)}`} />}
            submitLabel={t(cheque.direction === 'issued' ? 'leasing.cheques.settle.paidOut' : 'leasing.cheques.settle.submit')}
            processing={processing}
            onSubmit={() => form.post(route('cheques.settle', cheque.id), { preserveScroll: true, onSuccess: () => onOpenChange(false) })}
        >
            <FieldGroup className="grid gap-4">
                {(errors.cheque || errors.action) && <p className="text-[0.8125rem] text-destructive">{errors.cheque ?? errors.action}</p>}
                <TextField
                    id="cheque-settle-date"
                    type="date"
                    label={t('leasing.cheques.settle.date')}
                    value={data.date}
                    onChange={(value) => setData('date', value)}
                    error={errors.date}
                    max={todayIso()}
                />
                <TextareaField
                    id="cheque-settle-note"
                    label={t('leasing.cheques.dialogs.note')}
                    value={data.note}
                    onChange={(value) => setData('note', value)}
                    error={errors.note}
                    optional
                    rows={2}
                />
            </FieldGroup>
        </ActionDialog>
    );
}

/**
 * Take a cheque marked cleared or bounced by mistake back to unpaid on a
 * given day, with a note: the payment recorded from it is taken off the
 * bill. Offered to super admins only.
 */
function ChequeReopenDialog({ cheque, currency, open, onOpenChange }) {
    const { t } = useTranslation();
    const label = useChequeLabel()(cheque);
    const form = useForm({ date: todayIso(), note: '' });
    const { data, setData, errors, processing } = form;

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('leasing.cheques.reopen.title', { label })}
            description={<MoneyText currency={currency} text={(money) => `${money(cheque.amount)} · ${t(`leasing.cheques.reopen.description.${cheque.direction}`)}`} />}
            submitLabel={t('leasing.cheques.reopen.submit')}
            destructive
            processing={processing}
            onSubmit={() => form.post(route('cheques.reopen', cheque.id), { preserveScroll: true, onSuccess: () => onOpenChange(false) })}
        >
            <FieldGroup className="grid gap-4">
                {errors.cheque && <p className="text-[0.8125rem] text-destructive">{errors.cheque}</p>}
                <TextField
                    id="cheque-reopen-date"
                    type="date"
                    label={t('leasing.cheques.reopen.date')}
                    value={data.date}
                    onChange={(value) => setData('date', value)}
                    error={errors.date}
                    max={todayIso()}
                />
                <TextareaField
                    id="cheque-reopen-note"
                    label={t('leasing.cheques.dialogs.note')}
                    value={data.note}
                    onChange={(value) => setData('note', value)}
                    error={errors.note}
                    optional
                    rows={2}
                />
            </FieldGroup>
        </ActionDialog>
    );
}

/**
 * Move the cheques chosen in the list to one status on the same day. Only
 * statuses at least one of them can move to are offered; the rest of the
 * chosen cheques are left as they are.
 */
function ChequeBulkStatusDialog({ cheques, statuses, open, onOpenChange, onDone }) {
    const { t, formatDate } = useTranslation();
    const statusName = useChequeStatusName();
    const directions = [...new Set(cheques.map((cheque) => cheque.direction))];
    const direction = directions.length === 1 ? directions[0] : null;
    const movable = (status) =>
        cheques.filter(
            (cheque) =>
                canMoveTo(cheque, status) &&
                !isCollectMove(cheque, status) &&
                !isBackMove(cheque, status) &&
                (cheque.direction !== 'issued' || (status.stage !== cheque.status && statusesFor('issued', statuses).some((allowed) => allowed.id === status.id))),
        );
    const offered = statusesFor(direction, statuses).filter((status) => movable(status).length > 0);
    const form = useForm({
        cheque_ids: cheques.map((cheque) => cheque.id),
        cheque_status_id: offered.find((status) => status.stage !== 'cancelled')?.id ?? null,
        date: todayIso(),
        reason: '',
        note: '',
    });
    const { data, setData, errors, processing } = form;
    const chosen = offered.find((status) => status.id === data.cheque_status_id);
    const moving = chosen ? movable(chosen) : [];
    const postDated = chosen?.stage === 'deposited' ? moving.filter((cheque) => data.date && data.date < cheque.chequeDate) : [];

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('leasing.cheques.bulk.title', { count: cheques.length })}
            description={t('leasing.cheques.bulk.description')}
            submitLabel={chosen ? t('leasing.cheques.bulk.submit', { count: moving.length }) : t('leasing.cheques.statusDialog.submit')}
            destructive={['bounced', 'cancelled'].includes(chosen?.stage)}
            processing={processing}
            onSubmit={() => form.post(route('cheques.bulk-status'), { preserveScroll: true, onSuccess: onDone })}
        >
            {offered.length === 0 ? (
                <p className="rounded-lg bg-muted/60 px-3 py-2 text-[0.8125rem] text-muted-foreground">{t('leasing.cheques.bulk.noneCanMove')}</p>
            ) : (
                <FieldGroup className="grid gap-4">
                    {errors.action && <p className="text-[0.8125rem] text-destructive">{errors.action}</p>}
                    {errors.cheque_ids && <p className="text-[0.8125rem] text-destructive">{errors.cheque_ids}</p>}
                    <SelectField
                        id="cheque-bulk-status"
                        label={t('leasing.cheques.statusDialog.status')}
                        placeholder={t('leasing.cheques.statusDialog.choose')}
                        value={data.cheque_status_id}
                        onChange={(value) => setData('cheque_status_id', value)}
                        items={offered.map((status) => ({
                            value: status.id,
                            label: `${statusName(status, direction)} (${t('leasing.cheques.bulk.movable', { count: movable(status).length, total: cheques.length })})`,
                        }))}
                        error={errors.cheque_status_id}
                        description={
                            chosen &&
                            (moving.length < cheques.length
                                ? t('leasing.cheques.bulk.leftAsTheyAre', { count: cheques.length - moving.length })
                                : t('leasing.cheques.bulk.allMove'))
                        }
                    />
                    <StatusMoveFields
                        idPrefix="cheque-bulk"
                        chosen={chosen}
                        dateKey={chosen && STAGE_ACTIONS[chosen.stage] ? chosen.stage : 'other'}
                        data={data}
                        setData={setData}
                        errors={errors}
                    />
                    {postDated.length > 0 && (
                        <PostDatedNote>{t('leasing.cheques.bulk.postDated', { count: postDated.length, date: formatDate(data.date) })}</PostDatedNote>
                    )}
                </FieldGroup>
            )}
        </ActionDialog>
    );
}

/**
 * Two or three large choices side by side, one picked, each with an icon
 * and a line under it.
 */
function OptionCards({ label, value, onChange, options, error }) {
    return (
        <div role="radiogroup" aria-label={label} className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{label}</span>
            <div className="grid gap-2 sm:grid-cols-2">
                {options.map((option) => (
                    <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={value === option.value}
                        onClick={() => onChange(option.value)}
                        className={cn(
                            'flex items-start gap-2.5 rounded-lg border p-3 text-start transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                            value === option.value && 'border-brand-cyan bg-brand-cyan/[0.06] ring-1 ring-brand-cyan',
                        )}
                    >
                        <option.icon className={cn('mt-0.5 size-4 shrink-0', value === option.value ? 'text-brand-ink' : 'text-muted-foreground')} />
                        <span className="flex flex-col gap-0.5">
                            <span className="text-sm font-semibold">{option.title}</span>
                            <span className="text-xs text-muted-foreground">{option.description}</span>
                        </span>
                    </button>
                ))}
            </div>
            {error && <p className="text-[0.8125rem] text-destructive">{error}</p>}
        </div>
    );
}

/**
 * Settle a collected or submitted client contract cheque another way: the
 * client paid its amount in cash or by bank transfer and wants the cheque
 * back. The day, how, a photo of the proof, and where the cheque is now:
 * kept in the office, or already given back. The payment counts on the
 * contract as the cheque's would have.
 */
function ChequeSettleOtherwiseDialog({ cheque, currency, open, onOpenChange }) {
    const { t } = useTranslation();
    const label = useChequeLabel()(cheque);
    const form = useForm({ method: 'cash', date: todayIso(), custody: 'office', proof: null, note: '' });
    const { data, setData, errors, processing } = form;

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('leasing.cheques.settleOtherwise.title', { label })}
            description={<MoneyText currency={currency} text={(money) => `${money(cheque.amount)} · ${t('leasing.cheques.settleOtherwise.description')}`} />}
            submitLabel={t('leasing.cheques.settleOtherwise.submit')}
            processing={processing}
            onSubmit={() => form.post(route('cheques.settle-otherwise', cheque.id), { forceFormData: true, preserveScroll: true, onSuccess: () => onOpenChange(false) })}
        >
            <FieldGroup className="grid gap-4">
                {errors.cheque && <p className="text-[0.8125rem] text-destructive">{errors.cheque}</p>}
                <OptionCards
                    label={t('leasing.cheques.settleOtherwise.method')}
                    value={data.method}
                    onChange={(value) => setData('method', value)}
                    error={errors.method}
                    options={[
                        { value: 'cash', icon: BanknoteIcon, title: t('leasing.cheques.settleOtherwise.by.cash'), description: t('leasing.cheques.settleOtherwise.cashHint') },
                        { value: 'bank_transfer', icon: LandmarkIcon, title: t('leasing.cheques.settleOtherwise.by.bank_transfer'), description: t('leasing.cheques.settleOtherwise.transferHint') },
                    ]}
                />
                <TextField
                    id="cheque-settle-otherwise-date"
                    type="date"
                    label={t('leasing.cheques.settleOtherwise.date')}
                    value={data.date}
                    max={todayIso()}
                    onChange={(value) => setData('date', value)}
                    error={errors.date}
                />
                <OptionCards
                    label={t('leasing.cheques.settleOtherwise.where')}
                    value={data.custody}
                    onChange={(value) => setData('custody', value)}
                    error={errors.custody}
                    options={[
                        { value: 'office', icon: Building2Icon, title: t('leasing.cheques.settleOtherwise.custody.office'), description: t('leasing.cheques.settleOtherwise.officeHint') },
                        { value: 'client', icon: UserRoundCheckIcon, title: t('leasing.cheques.settleOtherwise.custody.client'), description: t('leasing.cheques.settleOtherwise.clientHint') },
                    ]}
                />
                <ChequePhotoInput
                    id="cheque-settle-otherwise-proof"
                    label={t(`leasing.cheques.settleOtherwise.proof.${data.method}`)}
                    required
                    file={data.proof}
                    url={null}
                    onFile={(file) => shrinkImage(file).then((smaller) => setData('proof', smaller))}
                    onRemove={() => setData('proof', null)}
                    error={errors.proof}
                />
                <TextareaField
                    id="cheque-settle-otherwise-note"
                    label={t('leasing.cheques.dialogs.note')}
                    value={data.note}
                    onChange={(value) => setData('note', value)}
                    error={errors.note}
                    optional
                    rows={2}
                />
            </FieldGroup>
        </ActionDialog>
    );
}

/**
 * Give a settled cheque kept in the office back to the client, on a day.
 */
function ChequeHandBackDialog({ cheque, currency, open, onOpenChange }) {
    const { t } = useTranslation();
    const label = useChequeLabel()(cheque);
    const form = useForm({ date: todayIso(), note: '' });
    const { data, setData, errors, processing } = form;

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('leasing.cheques.handBack.title', { label })}
            description={<MoneyText currency={currency} text={(money) => `${money(cheque.amount)} · ${t('leasing.cheques.handBack.description', { name: cheque.party?.name ?? '' })}`} />}
            submitLabel={t('leasing.cheques.handBack.submit')}
            processing={processing}
            onSubmit={() => form.post(route('cheques.hand-back', cheque.id), { preserveScroll: true, onSuccess: () => onOpenChange(false) })}
        >
            <FieldGroup className="grid gap-4">
                {errors.cheque && <p className="text-[0.8125rem] text-destructive">{errors.cheque}</p>}
                <TextField
                    id="cheque-hand-back-date"
                    type="date"
                    label={t('leasing.cheques.handBack.date')}
                    value={data.date}
                    max={todayIso()}
                    onChange={(value) => setData('date', value)}
                    error={errors.date}
                />
                <TextareaField
                    id="cheque-hand-back-note"
                    label={t('leasing.cheques.dialogs.note')}
                    value={data.note}
                    onChange={(value) => setData('note', value)}
                    error={errors.note}
                    optional
                    rows={2}
                />
            </FieldGroup>
        </ActionDialog>
    );
}

/**
 * Every status a cheque has moved through, newest first, with who moved it and why.
 */
function ChequeHistoryDialog({ cheque, currency, open, onOpenChange }) {
    const { t, formatDate } = useTranslation();
    const label = useChequeLabel()(cheque);

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>{t('leasing.cheques.history.title', { label })}</DialogTitle>
                    <DialogDescription><Money value={cheque.amount} currency={currency} /></DialogDescription>
                </DialogHeader>
                <ol className="flex flex-col divide-y">
                    {shownHistory(cheque).map((update) => (
                        <li key={update.id} className="flex gap-4 py-3 first:pt-0 last:pb-0">
                            <span className="w-24 shrink-0 pt-0.5 text-xs font-medium text-muted-foreground tabular-nums">{formatDate(update.changedOn)}</span>
                            <div className="flex min-w-0 flex-col gap-1.5">
                                <span className="flex flex-wrap items-center gap-1.5">
                                    {update.previous && (
                                        <>
                                            <ChequeNamedStatusBadge status={update.previous} direction={cheque.direction} settledBy={cheque.settlement?.by} />
                                            <ArrowRightIcon aria-hidden="true" className="size-3.5 text-muted-foreground rtl:rotate-180" />
                                        </>
                                    )}
                                    {update.status && <ChequeNamedStatusBadge status={update.status} direction={cheque.direction} settledBy={cheque.settlement?.by} />}
                                </span>
                                {update.note && (
                                    <p dir="auto" className="text-[0.8125rem] text-pretty">
                                        {update.note}
                                    </p>
                                )}
                                {update.by && <span className="text-xs text-muted-foreground">{t('leasing.cheques.history.by', { name: update.by })}</span>}
                            </div>
                        </li>
                    ))}
                </ol>
            </DialogContent>
        </Dialog>
    );
}

function ChequeReplaceDialog({ cheque, banks, currency, open, onOpenChange }) {
    const { t } = useTranslation();
    const label = useChequeLabel()(cheque);
    const form = useForm({
        cheque_date: todayIso(),
        amount: cheque.amount,
        cheque_number: '',
        bank_name: cheque.bankName ?? '',
        account_holder: cheque.accountHolder ?? '',
        front_image: null,
        back_image: null,
    });
    const { data, setData, errors, processing } = form;
    const bind = (field) => ({ id: `cheque-replace-${field}`, value: data[field], onChange: (value) => setData(field, value), error: errors[field] });

    return (
        <ActionDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('leasing.cheques.dialogs.replaceTitle', { label })}
            description={t('leasing.cheques.dialogs.replaceDescription')}
            submitLabel={t('leasing.cheques.dialogs.replaceSave')}
            processing={processing}
            className="max-h-[92dvh] overflow-y-auto sm:max-w-xl"
            onSubmit={() => form.post(route('cheques.replace', cheque.id), { forceFormData: true, preserveScroll: true, onSuccess: () => onOpenChange(false) })}
        >
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <TextField {...bind('cheque_date')} type="date" label={t('leasing.cheques.fields.chequeDate')} />
                <MoneyField {...bind('amount')} label={t('leasing.cheques.fields.amount')} currency={currency} />
                <TextField {...bind('cheque_number')} label={t('leasing.cheques.fields.number')} inputClassName="font-mono" inputMode="numeric" />
                <TextField {...bind('bank_name')} label={t('leasing.cheques.fields.bank')} list="cheque-replace-banks" />
                <TextField {...bind('account_holder')} label={t(`leasing.cheques.fields.holder.${cheque.direction}`)} optional className="sm:col-span-2" dir="auto" />
                <ChequePhotoInput
                    id="cheque-replace-front"
                    label={t('leasing.cheques.fields.front')}
                    required
                    file={data.front_image}
                    onFile={(file) => setData('front_image', file)}
                    onRemove={() => setData('front_image', null)}
                    error={errors.front_image}
                />
                <ChequePhotoInput
                    id="cheque-replace-back"
                    label={t('leasing.cheques.fields.back')}
                    required={cheque.direction === 'received'}
                    file={data.back_image}
                    onFile={(file) => setData('back_image', file)}
                    onRemove={() => setData('back_image', null)}
                    error={errors.back_image}
                />
            </FieldGroup>
            <datalist id="cheque-replace-banks">
                {banks.map((bank) => (
                    <option key={bank} value={bank} />
                ))}
            </datalist>
        </ActionDialog>
    );
}

function ChequePhotoDialog({ cheque, open, onOpenChange }) {
    const { t } = useTranslation();
    const label = useChequeLabel()(cheque);
    const sides = [
        { key: 'front', url: cheque.frontImageUrl },
        { key: 'back', url: cheque.backImageUrl },
    ].filter((side) => side.url);
    const [downloaded, setDownloaded] = useState(null);

    /**
     * Start the download straight from the server, inside the click itself,
     * so the browser saves it at once and lets a second file follow.
     */
    const saveFrom = (url) => {
        const link = document.createElement('a');
        link.href = url;
        link.download = '';
        link.rel = 'noopener';
        document.body.appendChild(link);
        link.click();
        link.remove();
    };

    const download = (kind) => {
        if (kind === 'pdf') {
            saveFrom(route('cheques.images-pdf', cheque.id));
        } else {
            sides.forEach((side, index) => setTimeout(() => saveFrom(route('cheques.image', { cheque: cheque.id, side: side.key, download: 1 })), index * 400));
        }

        setDownloaded(kind);
        setTimeout(() => setDownloaded(null), 2500);
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
                <DialogHeader>
                    <DialogTitle>{t('leasing.cheques.dialogs.photoTitle', { label })}</DialogTitle>
                    <DialogDescription>{[cheque.bankName, cheque.accountHolder].filter(Boolean).join(' · ') || ' '}</DialogDescription>
                </DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" size="sm" onClick={() => download('pdf')}>
                        <FileTextIcon />
                        {downloaded === 'pdf' ? t('leasing.cheques.photo.downloading') : t('leasing.cheques.photo.downloadPdf')}
                    </Button>
                    {sides.length > 0 && (
                        <Button type="button" size="sm" variant="outline" onClick={() => download('photos')}>
                            <DownloadIcon />
                            {downloaded === 'photos' ? t('leasing.cheques.photo.downloading') : t('leasing.cheques.photo.downloadPhotos')}
                        </Button>
                    )}
                </div>
                <div className="flex flex-col gap-4">
                    {sides.map((side) => (
                        <figure key={side.key} className="flex flex-col gap-1.5">
                            <figcaption className="text-xs font-medium text-muted-foreground">{t(`leasing.cheques.photo.${side.key}`)}</figcaption>
                            <a href={side.url} target="_blank" rel="noreferrer" className="overflow-hidden rounded-xl bg-muted ring-1 ring-foreground/10">
                                <img src={side.url} alt={t('leasing.cheques.photo.view', { label })} className="max-h-[60vh] w-full object-contain" />
                            </a>
                        </figure>
                    ))}
                </div>
            </DialogContent>
        </Dialog>
    );
}

/**
 * The cheques of an agreement (or the whole register) as a table, with a
 * menu per cheque for what can happen next: record its details, move it to
 * another of the company's `statuses` (approved, bounced or cancelled;
 * clicking its status does too), see its history or replace it. A super
 * admin can also take an approved or bounced one back to pending, as the
 * server says (`canReopen`). `showParty` adds who it is from or to and
 * under which agreement; `selectable` adds checkboxes for updating the
 * status of several cheques at once; `quickSettle` adds an Approve button
 * to a pending cheque. `variant="sheet"` lays the cheques out like a
 * spreadsheet, one value to a cell and a total underneath. `readOnly`
 * leaves only looking: no status changes, approving or ticking.
 */
export default function ChequeSchedule({
    cheques,
    currency,
    statuses: allStatuses = [],
    showParty = false,
    selectable: isSelectable = false,
    banks = [],
    quickSettle: settleWay = false,
    variant = 'default',
    readOnly = false,
}) {
    const { t, formatDate } = useTranslation();
    const statusDateText = useStatusDateText();
    const can = useCan();
    // Only those who may change a cheque's status are offered its moves, the quick settle and the bulk update.
    const mayMove = !readOnly && can('cheques.status');
    const statuses = mayMove ? allStatuses : [];
    const selectable = mayMove && isSelectable;
    const quickSettle = mayMove && settleWay;
    const label = useChequeLabel();
    const [dialog, setDialog] = useState(null);
    const [selected, setSelected] = useState([]);
    const close = (open) => !open && setDialog(null);
    // A cheque the user may not work on (`locked`, as on a property's payments page) is only shown.
    const mayMoveCheque = (cheque) => mayMove && !cheque.locked;
    const statusesFor = (cheque) => (mayMoveCheque(cheque) ? statuses : []);
    // Only the chosen cheques still listed, after paging or filtering, that the user may work on.
    const selectedCheques = cheques.filter((cheque) => selected.includes(cheque.id) && !cheque.locked);
    const isSheet = variant === 'sheet';
    const total = Math.round(cheques.reduce((sum, cheque) => sum + Number(cheque.amount), 0) * 100) / 100;

    const name = (cheque) =>
        cheque.purpose === 'security_deposit' ? t('leasing.cheques.purposes.security_deposit') : t('leasing.cheques.schedule.chequeNumber', { number: cheque.sequence });

    // What the cheque is for, under its date: the schedule place and period end here, the agreement in the register.
    const describe = (cheque) => {
        if (showParty) {
            return [name(cheque), cheque.agreement?.number].filter(Boolean).join(' · ');
        }

        if (cheque.replacesId) {
            return `${name(cheque)} · ${t('leasing.cheques.replacementFor')}`;
        }

        return cheque.periodEnd ? `${name(cheque)} · ${t('leasing.cheques.schedule.until', { date: formatDate(cheque.periodEnd) })}` : name(cheque);
    };

    // The status, clicked to change it when it can move on.
    const statusBadge = (cheque) => {
        const badge = <ChequeStatusBadge status={cheque.status} direction={cheque.direction} isOverdue={cheque.isOverdue} chequeStatus={cheque.chequeStatus} settlement={cheque.settlement} />;

        return statusesFor(cheque).some((status) => canMoveTo(cheque, status) && status.stage !== 'cancelled' && !isBackMove(cheque, status)) ? (
            <button
                type="button"
                onClick={() => setDialog({ type: 'status', cheque, nextOnly: true })}
                aria-label={t('leasing.cheques.actions.updateStatusOf', { label: label(cheque) })}
                title={t('leasing.cheques.actions.updateStatus')}
                className="rounded-full transition hover:opacity-80 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
                {badge}
            </button>
        ) : (
            badge
        );
    };

    // A collected client's cheque is submitted to the bank next, on a day noted then.
    const submitStatus = statuses.find((status) => status.stage === 'deposited');
    const collectStatus = statuses.find((status) => status.stage === 'received');
    const settleButton = (cheque, className) =>
        quickSettle &&
        !cheque.locked && (
            <>
                {collectStatus && can('cheques.edit') && isCollectMove(cheque, collectStatus) && (
                    <Button type="button" variant="outline" size="xs" onClick={() => setDialog({ type: 'collect', cheque })} className={className}>
                        <HandCoinsIcon data-icon="inline-start" />
                        {t('leasing.cheques.collect.button')}
                    </Button>
                )}
                {submitStatus && cheque.status === 'received' && canMoveTo(cheque, submitStatus) && (
                    <Button type="button" variant="outline" size="xs" onClick={() => setDialog({ type: 'status', cheque, statusId: submitStatus.id })} className={className}>
                        <LandmarkIcon data-icon="inline-start" />
                        {t('leasing.cheques.submit.button')}
                    </Button>
                )}
                {mayMove && cheque.settlement?.custody === 'office' && (
                    <Button type="button" variant="outline" size="xs" onClick={() => setDialog({ type: 'handBack', cheque })} className={className}>
                        <UserRoundCheckIcon data-icon="inline-start" />
                        {t('leasing.cheques.handBack.button')}
                    </Button>
                )}
                {cheque.canSettle && (
                    <Button type="button" variant="outline" size="xs" onClick={() => setDialog({ type: 'settle', cheque })} className={cn('text-success', className)}>
                        <CircleCheckIcon data-icon="inline-start" />
                        {t(cheque.direction === 'issued' ? 'leasing.cheques.settle.paidOut' : 'leasing.cheques.settle.button')}
                    </Button>
                )}
            </>
        );

    // Whom the cheques are from or to: one word when they all go the same way.
    const directions = [...new Set(cheques.map((cheque) => cheque.direction))];
    const partyHeader =
        directions.length === 1 ? t(`leasing.cheques.columns.${directions[0] === 'received' ? 'from' : 'to'}`) : t('leasing.cheques.columns.party');

    const sheetColumns = [
        {
            id: 'date',
            header: t('leasing.cheques.columns.date'),
            cell: (cheque) => <span className="font-medium tabular-nums">{formatDate(cheque.chequeDate)}</span>,
        },
        {
            id: 'agreement',
            header: t('leasing.cheques.columns.agreement'),
            cell: (cheque) => (
                <span className="flex items-center gap-1.5">
                    {cheque.agreement && (
                        <Link href={agreementHref(cheque.agreement)} className="font-medium underline-offset-4 hover:text-brand-ink hover:underline">
                            {cheque.agreement.number}
                        </Link>
                    )}
                    <span className="text-xs text-muted-foreground tabular-nums" title={cheque.replacesId ? t('leasing.cheques.replacementFor') : undefined}>
                        {cheque.purpose === 'security_deposit' ? t('leasing.cheques.deposit') : `#${cheque.sequence}`}
                        {cheque.replacesId && <RefreshCwIcon aria-hidden="true" className="ms-1 inline size-3" />}
                    </span>
                </span>
            ),
        },
        ...(showParty
            ? [
                  {
                      id: 'party',
                      header: partyHeader,
                      cell: (cheque) =>
                          cheque.party ? (
                              <Link
                                  href={partyHref(cheque)}
                                  dir="auto"
                                  title={cheque.party.name}
                                  className="block max-w-60 truncate underline-offset-4 hover:text-brand-ink hover:underline"
                              >
                                  {cheque.party.name}
                              </Link>
                          ) : (
                              <span className="text-muted-foreground">—</span>
                          ),
                  },
              ]
            : []),
        {
            id: 'number',
            header: t('leasing.cheques.columns.number'),
            cell: (cheque) =>
                cheque.chequeNumber ? (
                    <span className="flex items-center gap-1.5">
                        <span className="font-mono text-[0.8125rem]">{cheque.chequeNumber}</span>
                        {cheque.frontImageUrl && (
                            <button
                                type="button"
                                onClick={() => setDialog({ type: 'photo', cheque })}
                                aria-label={t('leasing.cheques.photo.view', { label: label(cheque) })}
                                title={t('leasing.cheques.actions.viewPhoto')}
                                className="rounded text-muted-foreground transition hover:text-brand-ink focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                            >
                                <ImageIcon className="size-3.5" />
                            </button>
                        )}
                    </span>
                ) : (
                    <span className={cn('text-xs', cheque.isDueNow ? 'font-medium text-warning' : 'text-muted-foreground')}>
                        {t(`leasing.cheques.notRecorded.${cheque.direction}`)}
                    </span>
                ),
        },
        {
            id: 'bank',
            header: t('leasing.cheques.columns.bank'),
            cell: (cheque) =>
                cheque.bankName ? (
                    <span dir="auto" title={cheque.bankName} className="block max-w-36 truncate">
                        {cheque.bankName}
                    </span>
                ) : (
                    <span className="text-muted-foreground">—</span>
                ),
        },
        {
            id: 'amount',
            header: t('leasing.common.amount'),
            align: 'end',
            cell: (cheque) => <span className="font-semibold tabular-nums"><Money value={cheque.amount} currency={currency} /></span>,
        },
        {
            id: 'status',
            header: t('leasing.common.status'),
            cell: (cheque) => (
                <div className="flex items-center gap-1.5">
                    {statusBadge(cheque)}
                    {settleButton(cheque, 'h-6')}
                </div>
            ),
        },
        {
            id: 'statusDate',
            header: t('leasing.cheques.columns.statusDate'),
            cell: (cheque) => {
                const date = statusDateOf(cheque);

                return date ? (
                    <span className={cn('tabular-nums', cheque.status === 'cleared' && 'font-medium text-success')} title={statusDateText(cheque) ?? undefined}>
                        {formatDate(date)}
                    </span>
                ) : (
                    <span className="text-muted-foreground">—</span>
                );
            },
        },
    ];

    const columns = [
        {
            id: 'cheque',
            header: t('leasing.cheques.columns.cheque'),
            cell: (cheque) => (
                <div className="flex items-center gap-3">
                    {cheque.frontImageUrl ? (
                        <button
                            type="button"
                            onClick={() => setDialog({ type: 'photo', cheque })}
                            className="h-9 w-14 shrink-0 overflow-hidden rounded-lg bg-muted ring-1 ring-foreground/10 transition hover:ring-brand-cyan focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                            aria-label={t('leasing.cheques.photo.view', { label: label(cheque) })}
                        >
                            <img src={cheque.frontImageUrl} alt="" className="size-full object-cover" loading="lazy" />
                        </button>
                    ) : (
                        <span
                            className={cn(
                                'flex h-9 w-14 shrink-0 items-center justify-center rounded-lg',
                                cheque.direction === 'received' ? 'bg-success/10 text-success' : 'bg-brand-cyan/12 text-brand-ink',
                            )}
                            title={t(`leasing.cheques.direction.${cheque.direction}`)}
                        >
                            {cheque.direction === 'received' ? <ArrowDownLeftIcon className="size-4" /> : <ArrowUpRightIcon className="size-4" />}
                        </span>
                    )}
                    <div className="flex min-w-0 flex-col">
                        <span className="font-semibold tabular-nums">{formatDate(cheque.chequeDate)}</span>
                        <span className="max-w-56 truncate text-xs text-muted-foreground">{describe(cheque)}</span>
                    </div>
                </div>
            ),
        },
        ...(showParty
            ? [
                  {
                      id: 'party',
                      header: t('leasing.cheques.columns.party'),
                      cell: (cheque) =>
                          cheque.party ? (
                              <div className="flex max-w-52 flex-col">
                                  <Link href={partyHref(cheque)} dir="auto" className="truncate font-medium underline-offset-4 hover:text-brand-ink hover:underline">
                                      {cheque.party.name}
                                  </Link>
                                  <Link href={agreementHref(cheque.agreement)} dir="auto" className="truncate text-xs text-muted-foreground underline-offset-4 hover:text-brand-ink hover:underline">
                                      {cheque.property?.name ?? t(`leasing.cheques.direction.${cheque.direction}`)}
                                  </Link>
                              </div>
                          ) : null,
                  },
              ]
            : []),
        {
            id: 'amount',
            header: t('leasing.common.amount'),
            align: 'end',
            cell: (cheque) => <span className="font-semibold tabular-nums"><Money value={cheque.amount} currency={currency} /></span>,
        },
        {
            id: 'details',
            header: t('leasing.cheques.columns.details'),
            cell: (cheque) =>
                cheque.chequeNumber ? (
                    <div className="flex flex-col">
                        <span className="font-mono text-sm">{cheque.chequeNumber}</span>
                        <span dir="auto" className="max-w-32 truncate text-xs text-muted-foreground">{cheque.bankName}</span>
                    </div>
                ) : (
                    <span className={cn('text-xs', cheque.isDueNow ? 'font-medium text-warning' : 'text-muted-foreground')}>
                        {t(`leasing.cheques.notRecorded.${cheque.direction}`)}
                    </span>
                ),
        },
        {
            id: 'status',
            header: t('leasing.common.status'),
            cell: (cheque) => (
                <div className="flex flex-col items-start gap-1">
                    {statusBadge(cheque)}
                    <StatusDate cheque={cheque} />
                    {settleButton(cheque)}
                    {cheque.payment && (
                        <Link href={cheque.payment.url} className="text-xs font-medium text-brand-ink underline-offset-4 hover:underline">
                            {cheque.payment.payment_number}
                        </Link>
                    )}
                </div>
            ),
        },
    ];

    return (
        <>
            {selectable && selectedCheques.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 border-b bg-brand-cyan/[0.06] px-4 py-2 sm:px-5 lg:px-6">
                    <span className="text-sm font-medium">{t('leasing.cheques.bulk.selected', { count: selectedCheques.length })}</span>
                    <div className="ms-auto flex items-center gap-2">
                        <Button type="button" variant="ghost" size="sm" onClick={() => setSelected([])}>
                            <XIcon data-icon="inline-start" />
                            {t('leasing.cheques.bulk.clear')}
                        </Button>
                        <Button type="button" variant="brand" size="sm" onClick={() => setDialog({ type: 'bulk' })}>
                            <ArrowRightLeftIcon data-icon="inline-start" />
                            {t('leasing.cheques.bulk.update')}
                        </Button>
                    </div>
                </div>
            )}

            <DataTable
                columns={isSheet ? sheetColumns : columns}
                rows={cheques}
                variant={variant}
                totals={
                    isSheet && cheques.length > 0
                        ? {
                              date: (
                                  <span className="flex items-baseline gap-1.5">
                                      {t('leasing.cheques.columns.total')}
                                      <span className="text-xs font-normal text-muted-foreground">{t('leasing.cheques.count', { count: cheques.length })}</span>
                                  </span>
                              ),
                              amount: <span className="tabular-nums"><Money value={total} currency={currency} /></span>,
                          }
                        : undefined
                }
                selection={
                    selectable
                        ? { selected, onChange: setSelected, label: (cheque) => t('leasing.cheques.bulk.select', { label: label(cheque) }), allLabel: t('leasing.cheques.bulk.selectAll') }
                        : undefined
                }
                actions={(cheque) => (
                    <div className="flex items-center justify-end gap-1">
                        {cheque.invoiceUrl && can('invoices.view') && (
                            <Button
                                variant="outline"
                                size="xs"
                                nativeButton={false}
                                render={<Link href={cheque.invoiceUrl} />}
                                aria-label={t('leasing.cheques.actions.openInvoiceOf', { label: label(cheque) })}
                                title={t('leasing.cheques.actions.openInvoice')}
                            >
                                <FileTextIcon data-icon="inline-start" />
                                {t('leasing.cheques.actions.invoice')}
                            </Button>
                        )}
                        <ChequeActions
                            cheque={cheque}
                            statuses={statusesFor(cheque)}
                            canAct={mayMoveCheque(cheque)}
                            onOpen={(type, statusId) => setDialog({ type: isCollectMove(cheque, statuses.find((status) => status.id === statusId) ?? {}) ? 'collect' : type, cheque, statusId })}
                            size={isSheet ? 'icon-xs' : 'icon-sm'}
                        />
                    </div>
                )}
            />

            {dialog?.type === 'details' && <ChequeDetailsDialog key={dialog.cheque.id} cheque={dialog.cheque} banks={banks} currency={currency} open onOpenChange={close} />}
            {dialog?.type === 'collect' && (
                <ChequeDetailsDialog key={`collect-${dialog.cheque.id}`} cheque={dialog.cheque} banks={banks} currency={currency} open onOpenChange={close} collecting />
            )}
            {dialog?.type === 'status' && (
                <ChequeStatusDialog
                    key={`${dialog.cheque.id}-${dialog.statusId ?? 'any'}-${dialog.nextOnly ? 'next' : 'all'}`}
                    nextOnly={dialog.nextOnly}
                    cheque={dialog.cheque}
                    statuses={statuses}
                    statusId={dialog.statusId}
                    currency={currency}
                    open
                    onOpenChange={close}
                    onCollect={() => setDialog({ type: 'collect', cheque: dialog.cheque })}
                />
            )}
            {dialog?.type === 'bulk' && (
                <ChequeBulkStatusDialog
                    cheques={selectedCheques}
                    statuses={statuses}
                    open
                    onOpenChange={close}
                    onDone={() => {
                        setDialog(null);
                        setSelected([]);
                    }}
                />
            )}
            {dialog?.type === 'settle' && (
                <ChequeSettleDialog
                    key={dialog.cheque.id}
                    cheque={dialog.cheque}
                    currency={currency}
                    open
                    onOpenChange={close}
                />
            )}
            {dialog?.type === 'reopen' && <ChequeReopenDialog key={dialog.cheque.id} cheque={dialog.cheque} currency={currency} open onOpenChange={close} />}
            {dialog?.type === 'history' && <ChequeHistoryDialog key={dialog.cheque.id} cheque={dialog.cheque} currency={currency} open onOpenChange={close} />}
            {dialog?.type === 'replace' && <ChequeReplaceDialog key={dialog.cheque.id} cheque={dialog.cheque} banks={banks} currency={currency} open onOpenChange={close} />}
            {dialog?.type === 'settleOtherwise' && <ChequeSettleOtherwiseDialog key={dialog.cheque.id} cheque={dialog.cheque} currency={currency} open onOpenChange={close} />}
            {dialog?.type === 'handBack' && <ChequeHandBackDialog key={dialog.cheque.id} cheque={dialog.cheque} currency={currency} open onOpenChange={close} />}
            {dialog?.type === 'photo' && <ChequePhotoDialog key={dialog.cheque.id} cheque={dialog.cheque} open onOpenChange={close} />}
        </>
    );
}

/**
 * Cheques as a short list for a side column: amount, which cheque under
 * which agreement (and who, with `showParty`), its date and status. Each
 * row opens the agreement the cheque belongs to; a cheque given without
 * its agreement is a plain row.
 */
export function ChequeList({ cheques, currency, showParty = false, empty }) {
    const { t, formatDate } = useTranslation();
    const label = useChequeLabel();

    if (cheques.length === 0) {
        return <p className="text-sm text-muted-foreground">{empty}</p>;
    }

    return (
        <ul className="-mx-2 flex flex-col">
            {cheques.map((cheque) => {
                const Row = cheque.agreement ? Link : 'div';

                return (
                    <li key={cheque.id}>
                        <Row
                            {...(cheque.agreement && { href: agreementHref(cheque.agreement) })}
                            className={cn(
                                'flex items-center gap-3 rounded-xl px-2 py-2.5',
                                cheque.agreement && 'transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                            )}
                        >
                            <span
                                className={cn(
                                    'flex size-9 shrink-0 items-center justify-center rounded-xl',
                                    cheque.status === 'bounced'
                                        ? 'bg-destructive/10 text-destructive'
                                        : cheque.direction === 'received'
                                          ? 'bg-success/10 text-success'
                                          : 'bg-brand-cyan/12 text-brand-ink',
                                )}
                            >
                                {cheque.status === 'bounced' ? (
                                    <Undo2Icon className="size-4" />
                                ) : cheque.direction === 'received' ? (
                                    <ArrowDownLeftIcon className="size-4" />
                                ) : (
                                    <ArrowUpRightIcon className="size-4" />
                                )}
                            </span>
                            <span className="flex min-w-0 flex-1 flex-col">
                                <span className="truncate text-sm font-semibold tabular-nums"><Money value={cheque.amount} currency={currency} /></span>
                                <span className="truncate text-xs text-muted-foreground" dir="auto">
                                    {[showParty ? cheque.party?.name : null, label(cheque), cheque.agreement?.number].filter(Boolean).join(' · ')}
                                </span>
                            </span>
                            <span className="flex max-w-[45%] min-w-0 flex-col items-end gap-1">
                                <span className="text-xs whitespace-nowrap tabular-nums">{formatDate(cheque.chequeDate)}</span>
                                <ChequeStatusBadge status={cheque.status} direction={cheque.direction} isOverdue={cheque.isOverdue} chequeStatus={cheque.chequeStatus} settlement={cheque.settlement} />
                            </span>
                        </Row>
                    </li>
                );
            })}
        </ul>
    );
}
