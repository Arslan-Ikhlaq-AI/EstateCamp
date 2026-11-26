import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { useTranslation } from '@/hooks/use-translation';
import { cn } from '@/lib/utils';
import { Building2Icon, LockIcon, PowerOffIcon } from 'lucide-react';
import { useMemo } from 'react';

/**
 * Every permission key (`{page}.{action}`), in catalog order.
 */
export const permissionKeysOf = (modules) => modules.flatMap((module) => module.pages.flatMap((page) => page.actions.map((action) => `${page.key}.${action}`)));

/**
 * The menus with each page marked as locked: switched off for the company
 * (`off`), or about the whole company for someone limited to some camps
 * (`companyWide`). A locked page counts as not enabled. Also returns every
 * key, and the keys that may be given at all.
 */
export function usePermissionPages(modules, companyWide, isCampRole) {
    const shownModules = useMemo(
        () =>
            modules.map((module) => ({
                ...module,
                pages: module.pages.map((page) => {
                    const lockedBy = !page.enabled ? 'off' : isCampRole && companyWide.includes(page.key) ? 'companyWide' : null;

                    return { ...page, enabled: lockedBy === null, lockedBy };
                }),
            })),
        [modules, companyWide, isCampRole],
    );
    const allKeys = useMemo(() => permissionKeysOf(modules), [modules]);
    const enabledKeys = useMemo(() => permissionKeysOf(shownModules.map((module) => ({ ...module, pages: module.pages.filter((page) => page.enabled) }))), [shownModules]);

    return { shownModules, allKeys, enabledKeys };
}

/**
 * The list after ticking or unticking one action. Ticking an action ticks
 * seeing its page too, and unticking seeing it unticks the rest of the page.
 * `mayChange(page, key)` says which boxes may move.
 */
export function togglePermission(permissions, allKeys, mayChange, page, action, checked) {
    const next = new Set(permissions);
    const key = `${page.key}.${action}`;
    const viewKey = `${page.key}.view`;

    if (checked) {
        next.add(key);

        if (action !== 'view' && page.actions.includes('view') && mayChange(page, viewKey)) {
            next.add(viewKey);
        }
    } else {
        next.delete(key);

        if (action === 'view') {
            page.actions.forEach((other) => mayChange(page, `${page.key}.${other}`) && next.delete(`${page.key}.${other}`));
        }
    }

    return allKeys.filter((candidate) => next.has(candidate));
}

/**
 * The list after ticking or unticking everything that may move in a menu.
 */
export function setModulePermissions(permissions, allKeys, mayChange, module, on) {
    const next = new Set(permissions);

    module.pages.forEach((page) =>
        page.actions.forEach((action) => {
            const key = `${page.key}.${action}`;

            if (mayChange(page, key)) {
                on ? next.add(key) : next.delete(key);
            }
        }),
    );

    return allKeys.filter((candidate) => next.has(candidate));
}

/**
 * One top menu's pages, each with its actions to tick. A page the company
 * has switched off, a page about the whole company for someone limited to
 * some camps, and a permission the signed-in user lacks, cannot be ticked.
 * `flat` drops the card, for menus listed one under another in one box.
 */
export function ModuleCard({ module, shown, isEditable, mayChange, onToggle, onModule, flat = false }) {
    const { t, tOr, formatNumber } = useTranslation();
    const keys = module.pages.filter((page) => page.enabled).flatMap((page) => page.actions.map((action) => `${page.key}.${action}`));
    const on = keys.filter((key) => shown.has(key)).length;
    const title = t(`permissions.modules.${module.key}`);
    const count = t('permissions.user.selected', { count: formatNumber(on), total: formatNumber(keys.length) });
    const quickPicks = isEditable && keys.length > 0 && (
        <>
            <Button type="button" variant="ghost" size="sm" onClick={() => onModule(module, true)}>
                {t('permissions.user.all')}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => onModule(module, false)}>
                {t('permissions.user.none')}
            </Button>
        </>
    );
    const pages = (
        <ul className="flex flex-col divide-y">
                {module.pages.map((page) => (
                    <li key={page.key} className={cn('flex flex-col gap-2.5 px-4 py-3 sm:px-5 md:flex-row md:items-center lg:px-6', !page.enabled && 'bg-muted/30')}>
                        <span className="flex min-w-0 items-center gap-2 md:w-56 md:shrink-0">
                            <span className={cn('text-sm font-medium', !page.enabled && 'text-muted-foreground')}>{t(`permissions.pages.${page.key}`)}</span>
                            {page.lockedBy === 'off' && (
                                <Badge variant="secondary" title={t('permissions.user.off')}>
                                    <PowerOffIcon data-icon="inline-start" />
                                    {t('permissions.user.offShort')}
                                </Badge>
                            )}
                            {page.lockedBy === 'companyWide' && (
                                <Badge variant="secondary" title={t('permissions.user.companyWide')}>
                                    <Building2Icon data-icon="inline-start" />
                                </Badge>
                            )}
                        </span>
                        <span className="flex flex-wrap gap-2">
                            {page.actions.map((action) => {
                                const key = `${page.key}.${action}`;
                                const id = `permission-${key}`;
                                const isLocked = isEditable && page.enabled && !mayChange(page, key);

                                return (
                                    <label
                                        key={key}
                                        htmlFor={id}
                                        title={page.lockedBy ? t(`permissions.user.${page.lockedBy === 'off' ? 'off' : 'companyWide'}`) : isLocked ? t('permissions.user.notYours') : undefined}
                                        className={cn(
                                            'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[0.8125rem] ring-1 ring-foreground/10 transition-colors select-none',
                                            shown.has(key) && page.enabled && 'bg-primary/[0.06] text-foreground ring-primary/30',
                                            mayChange(page, key) ? 'cursor-pointer hover:bg-muted/60' : 'cursor-default text-muted-foreground',
                                        )}
                                    >
                                        <Checkbox id={id} checked={shown.has(key)} disabled={!mayChange(page, key)} onCheckedChange={(checked) => onToggle(page, action, Boolean(checked))} />
                                        {tOr(`permissions.pageActions.${page.key}.${action}`, t(`permissions.actions.${action}`))}
                                        {isLocked && <LockIcon className="size-3 text-muted-foreground" />}
                                    </label>
                                );
                            })}
                        </span>
                    </li>
                ))}
            </ul>
    );

    if (flat) {
        return (
            <div>
                <div className="flex items-center gap-3 border-y bg-muted/40 px-4 py-2 sm:px-5 lg:px-6">
                    <span className="text-sm font-semibold">{title}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
                    {quickPicks && <span className="ms-auto flex gap-1">{quickPicks}</span>}
                </div>
                {pages}
            </div>
        );
    }

    return (
        <Card className="gap-0 py-0">
            <CardHeader className="border-b py-4">
                <CardTitle>{title}</CardTitle>
                <CardDescription className="tabular-nums">{count}</CardDescription>
                {quickPicks && <CardAction className="flex gap-1">{quickPicks}</CardAction>}
            </CardHeader>
            {pages}
        </Card>
    );
}
