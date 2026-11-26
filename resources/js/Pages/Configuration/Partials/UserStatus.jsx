import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { router } from '@inertiajs/react';
import { ContactRoundIcon, PowerOffIcon } from 'lucide-react';
import { useState } from 'react';

/**
 * One small checkbox with its label, and a line under it when `description`
 * is given. A box that cannot move says why on hover.
 */
function StatusBox({ id, label, description, checked, disabled, title, onCheckedChange, className }) {
    return (
        <label htmlFor={id} title={title} className={cn('flex items-start gap-2 text-[0.8125rem] select-none', disabled ? 'cursor-default' : 'cursor-pointer', className)}>
            <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} className={cn(description && 'mt-0.5')} />
            <span className="flex flex-col gap-0.5">
                <span className={cn('leading-none font-medium', description && 'text-sm font-semibold', disabled && !checked && 'text-muted-foreground')}>{label}</span>
                {description && <span className="text-xs text-pretty text-muted-foreground">{description}</span>}
            </span>
        </label>
    );
}

/**
 * A box saved on its own as soon as it moves, to `routeName` as `field`.
 * Unticking asks first in a pop-up; ticking saves at once. It sends no form
 * of its own, so it can sit inside another form, whose unsaved changes
 * stay as they are.
 */
function SavedBox({ user, routeName, field, icon: Icon, label, description, checked, disabled, title, dialog, className }) {
    const { t } = useTranslation();
    const [isAsking, setIsAsking] = useState(false);
    const [processing, setProcessing] = useState(false);

    const save = (value) =>
        router.patch(
            route(routeName, user.id),
            { [field]: value },
            {
                preserveScroll: true,
                preserveState: true,
                onStart: () => setProcessing(true),
                onFinish: () => setProcessing(false),
                onSuccess: () => setIsAsking(false),
            },
        );

    return (
        <>
            <StatusBox
                id={`user-${user.id}-${field}`}
                className={className}
                label={label}
                description={description}
                checked={checked}
                disabled={disabled || processing}
                title={title}
                onCheckedChange={(value) => (value ? save(true) : setIsAsking(true))}
            />

            <Dialog open={isAsking} onOpenChange={(open) => !processing && setIsAsking(open)}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <span className="mb-1 flex size-10 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
                            <Icon className="size-5" />
                        </span>
                        <DialogTitle>{t(`${dialog}.title`, { name: user.name })}</DialogTitle>
                        <DialogDescription>{t(`${dialog}.description`, { name: user.name })}</DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <DialogClose render={<Button type="button" variant="outline" disabled={processing} />}>{t(`${dialog}.cancel`)}</DialogClose>
                        <Button type="button" variant="destructive" disabled={processing} onClick={() => save(false)}>
                            {processing && <Spinner data-icon="inline-start" />}
                            {t(`${dialog}.confirm`)}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

/**
 * Whether the user may sign in. Unticking asks first, then switches them
 * off at once, which signs them out; ticking switches them back on. Only
 * someone who may change their access can move it, never for themselves.
 */
export function ActiveCheckbox({ user, withDescription = false, className }) {
    const { t } = useTranslation();
    const reason = user.isYou ? t('permissions.users.toggles.yourself') : !user.canEdit ? t('permissions.users.toggles.noAccess') : undefined;

    return (
        <SavedBox
            user={user}
            routeName="configuration.users.active"
            field="is_active"
            icon={PowerOffIcon}
            className={className}
            label={t('permissions.users.toggles.active')}
            description={withDescription ? t(user.isActive ? 'permissions.users.toggles.activeOn' : 'permissions.users.toggles.activeOff') : undefined}
            checked={user.isActive}
            disabled={!user.canEdit}
            title={reason}
            dialog="permissions.users.deactivate"
        />
    );
}

/**
 * Whether the user is one of the company's staff, with a staff record for
 * attendance and pay. Unticking asks first, then takes them off the staff
 * while they keep signing in with their role; ticking puts them back, with
 * their old record. A super admin is never on the staff, and a staff
 * sign-in without a role always is.
 */
export function StaffCheckbox({ user, withDescription = false, className }) {
    const { t } = useTranslation();
    const isFull = user.kind === 'super_admin' || user.kind === 'platform_admin';
    const isStaffOnly = user.kind === 'staff';
    const note = t(
        isFull
            ? 'permissions.users.toggles.staffSuperAdmin'
            : isStaffOnly
              ? 'permissions.users.toggles.staffOnly'
              : user.isStaff
                ? 'permissions.users.toggles.staffOn'
                : 'permissions.users.toggles.staffOff',
    );

    return (
        <SavedBox
            user={user}
            routeName="configuration.users.staff"
            field="is_staff"
            icon={ContactRoundIcon}
            className={className}
            label={t('permissions.users.toggles.staff')}
            description={withDescription ? note : undefined}
            checked={user.isStaff}
            disabled={!user.canEdit || isFull || isStaffOnly}
            title={!user.canEdit ? t('permissions.users.toggles.noAccess') : isFull || isStaffOnly ? note : undefined}
            dialog="permissions.users.removeStaff"
        />
    );
}
