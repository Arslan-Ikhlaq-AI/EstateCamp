import { BadgeCheckIcon, ClipboardCheckIcon, ListChecksIcon, ShapesIcon } from 'lucide-react';

/**
 * What differs between the configuration lists: icon, routes, the list each
 * entry's usage links to (and the filter it sets there), the translation
 * group for names, and any extra settings with their defaults.
 */
export const KINDS = {
    maintenanceStatus: {
        icon: ListChecksIcon,
        route: 'configuration.maintenance-statuses',
        usageRoute: 'maintenance.index',
        usageFilter: 'status',
        names: 'maintenance.statusNames',
        extras: { stage: 'open', color: 'cyan' },
    },
    maintenanceCategory: {
        icon: ShapesIcon,
        route: 'configuration.maintenance-categories',
        usageRoute: 'maintenance.index',
        usageFilter: 'category',
        names: 'maintenance.categoryNames',
    },
    chequeStatus: {
        icon: ClipboardCheckIcon,
        route: 'configuration.cheque-statuses',
        usageRoute: 'cheques.index',
        usageFilter: 'status',
        names: 'leasing.cheques.statusNames',
        extras: { stage: 'pending', color: 'cyan' },
    },
    staffRole: {
        icon: BadgeCheckIcon,
        route: 'configuration.staff-roles',
        usageRoute: 'staff.index',
        usageFilter: 'roles',
        names: 'staff.roleNames',
        extras: { level: 'site', staff_access: 'self', app_access: false },
    },
};

export const blankType = (kind, order) => ({ name: '', description: '', sort_order: order, is_active: true, ...KINDS[kind].extras });

// What a type's form sends: the shared fields plus its kind's extra settings.
export const typeValues = (kind, type) => ({
    name: type.name,
    description: type.description ?? '',
    sort_order: type.sort_order,
    is_active: type.is_active,
    ...Object.fromEntries(Object.keys(KINDS[kind].extras ?? {}).map((field) => [field, type[field]])),
});
