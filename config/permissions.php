<?php

use App\Http\Controllers\MaintenanceContractController;
use App\Models\MaintenanceContract;
use App\Models\UserRole;

/*
|--------------------------------------------------------------------------
| Permissions
|--------------------------------------------------------------------------
|
| Who may open what, in two layers.
|
| Company permissions: every page below can be switched off for a company
| from the platform admin's Companies page (stored in the company's
| `disabled_features`). A switched-off page is gone for everyone in that
| company, whatever their own permissions say.
|
| User permissions: each page lists what can be done on it, and each of
| those is one permission, named "{page}.{action}" (such as `rooms.create`).
| A user gets their role's defaults below, or the list their company's
| admin chose for them on the Users & permissions page.
|
| Camp permissions: area managers and camp bosses see only the properties
| given to them, and everything at them (see User::campPropertyIds()).
| Pages that add up the whole company (`company_wide`) are never theirs.
|
| Each action lists the routes it opens, and the `permission` middleware
| refuses any of them to a user without it. A route listed under several
| actions opens to anyone with one of them. Routes left out are open to
| every signed-in user (see `open_routes`); a test checks that no other
| route is missed.
|
*/

$amcPages = collect(MaintenanceContract::SERVICES)->mapWithKeys(function (string $service): array {
    $name = MaintenanceContractController::routeName($service);

    return ["amc_{$service}" => [
        'view' => [$name, "{$name}.show", "{$name}.document"],
        'create' => ["{$name}.create", "{$name}.store"],
        'edit' => ["{$name}.edit", "{$name}.update"],
    ]];
})->all();

/*
| What area managers and camp bosses do at their camps: see them, let
| rooms, keep the occupants living there, collect rent and cash, and look
| after maintenance and the attendance of the staff there.
*/
$campWork = [
    'dashboard.view', 'analyze.view',
    'properties.view', 'rooms.view', 'rooms.edit', 'shops.view', 'shops.edit', 'apartments.view', 'apartments.edit',
    'clients.view', 'clients.create', 'individuals.view', 'occupants.*', 'contracts.view', 'contracts.create', 'contracts.edit', 'rentals.*',
    'amc_visits.view',
    'invoices.view', 'payments_received.view', 'payments_received.create', 'rent_collections.view', 'rent_collections.create',
    'extra_payments_overview.view', 'commissions.view', 'deposits.view', 'extra_income.view', 'extra_income.create', 'cheques.view', 'maintenance_bills.view', 'maintenance_bills.pay', 'utility_bills.view', 'utility_bills.pay',
    'property_payments.view', 'property_payments.unpaid_cash', 'other_payments.view', 'other_payments.create', 'property_income.view', 'property_income.create',
    'out_contract_cheques.view', 'out_utilities.*', 'out_bank.view', 'out_cash.*', 'out_expenses.*',
    'staff.view', 'attendance.*',
    'maintenance.*',
    'report_occupancy.view', 'report_maintenance.view',
];

$reportPages = collect(['summary', 'payments', 'income', 'standard', 'vat', 'receivables', 'contracts', 'occupancy', 'maintenance', 'salaries'])->mapWithKeys(fn (string $report): array => [
    "report_{$report}" => ['view' => in_array($report, ['payments', 'standard', 'vat', 'contracts', 'occupancy', 'salaries'], true) ? ["reports.{$report}", "reports.{$report}.download"] : ["reports.{$report}"]],
])->all();

return [

    /*
    | The top menus (modules), each with its pages and every page's actions.
    | The order here is the order the permission screens show them in.
    */
    'modules' => [
        'overview' => [
            // The dashboard sends anyone without it to a page they may open, so it lists no route.
            'dashboard' => ['view' => []],
            'analyze' => ['view' => ['analyze', 'analyze.chart']],
            // Scout, the AI assistant that works through the company's MCP server.
            'assistant' => ['view' => ['assistant', 'assistant.ask', 'assistant.chats.show', 'assistant.chats.update', 'assistant.chats.destroy', 'assistant.chats.rate', 'assistant.keys.store', 'assistant.keys.destroy']],
            // Everything recorded in one month, as a folder of spreadsheets, receipts and photos.
            'month_download' => ['view' => ['month-download']],
        ],

        'properties' => [
            'properties' => [
                'view' => ['properties.index', 'properties.show', 'properties.allocation'],
                'create' => ['properties.create', 'properties.store'],
                'edit' => ['properties.edit', 'properties.update', 'head-leases.deposit-image'],
            ],
            'rooms' => [
                'view' => ['rooms.index', 'rooms.show'],
                'create' => ['rooms.create', 'rooms.store'],
                'edit' => ['rooms.edit', 'rooms.update'],
            ],
            'shops' => [
                'view' => ['shops.index', 'shops.show'],
                'create' => ['shops.create', 'shops.store'],
                'edit' => ['shops.edit', 'shops.update'],
            ],
            'apartments' => [
                'view' => ['apartments.index', 'apartments.show'],
                'create' => ['apartments.create', 'apartments.store'],
                'edit' => ['apartments.edit', 'apartments.update'],
            ],
        ],

        'tenants' => [
            'clients' => [
                'view' => ['clients.index', 'clients.show'],
                'create' => ['clients.create', 'clients.store'],
                'edit' => ['clients.edit', 'clients.update'],
            ],
            'contracts' => [
                'view' => ['contracts.index', 'contracts.show', 'properties.tenant-contracts', 'commissions.proof', 'deposits.proof', 'commissions.settlements.proof', 'deposits.settlements.proof'],
                // Renewing writes the next contract.
                'create' => ['contracts.create', 'contracts.store', 'contracts.renew'],
                'edit' => ['contracts.edit', 'contracts.update', 'contracts.activate', 'contracts.notices.store', 'contracts.notices.link', 'contracts.notices.answer', 'properties.allocation.move'],
                'terminate' => ['contracts.terminate'],
            ],
            'individuals' => [
                'view' => ['individuals.index'],
            ],
            'rentals' => [
                'view' => ['rentals.index', 'rentals.show', 'commissions.proof', 'deposits.proof', 'commissions.settlements.proof', 'deposits.settlements.proof'],
                'create' => ['rentals.create', 'rentals.store'],
                'edit' => ['rentals.edit', 'rentals.update', 'properties.allocation.move'],
                'end' => ['rentals.end'],
            ],
            // The people living under contracts and rentals; nobody checks in.
            'occupants' => [
                'view' => ['occupants.index'],
                'create' => ['occupants.create', 'occupants.store'],
                // Moving someone to another contract or taking them off is an edit.
                'edit' => ['occupants.edit', 'occupants.update', 'occupants.place'],
                'remove' => ['occupants.destroy'],
            ],
        ],

        'landlords' => [
            'landlords' => [
                'view' => ['landlords.index', 'landlords.show'],
                'create' => ['landlords.create', 'landlords.store'],
                'edit' => ['landlords.edit', 'landlords.update'],
            ],
            'head_leases' => [
                'view' => ['head-leases.index', 'head-leases.show', 'head-leases.deposit-image'],
                'create' => ['head-leases.create', 'head-leases.store'],
                'edit' => ['head-leases.edit', 'head-leases.update'],
            ],
        ],

        'sales' => [
            // Quotations written from the company's templates and sent to landlords and companies.
            'quotations' => [
                'view' => ['quotations.index', 'quotations.history', 'quotations.show', 'quotations.sends.pdf', 'quotations.images.show'],
                // Writing, changing, copying and sending; a draft may be deleted, a sent quotation never.
                'create' => [
                    'quotations.create', 'quotations.store', 'quotations.edit', 'quotations.update', 'quotations.duplicate', 'quotations.destroy',
                    'quotations.send', 'quotations.images.store', 'quotations.images.show',
                ],
                // The types of quotation and the template of each.
                'types' => [
                    'quotation-types.index', 'quotation-types.create', 'quotation-types.store', 'quotation-types.edit', 'quotation-types.update',
                    'quotation-types.destroy', 'quotations.images.store', 'quotations.images.show',
                ],
                // Connecting the company's own WhatsApp number, which quotations are then sent from.
                'whatsapp' => ['quotation-whatsapp.edit', 'quotation-whatsapp.update', 'quotation-whatsapp.destroy'],
            ],
        ],

        'amcs' => [
            'amc_visits' => [
                'view' => ['amc-visits.index', 'amc-visits.report', 'amcs.contract'],
                'manage' => ['amc-visits.store', 'amc-visits.reschedule', 'amc-visits.status', 'amc-visits.destroy'],
            ],
            ...$amcPages,
        ],

        'extra_payments' => [
            'extra_payments_overview' => [
                'view' => ['extra-payments.index'],
            ],
            'commissions' => [
                'view' => ['commissions.index', 'commissions.proof', 'commissions.settlements.proof'],
                'settle' => ['commissions.receive', 'commissions.status', 'commissions.settlements.store', 'commissions.settlements.destroy'],
            ],
            'deposits' => [
                'view' => ['deposits.index', 'deposits.proof', 'deposits.settlements.proof'],
                // Giving back, keeping and using for rent are all settling the deposit.
                'settle' => ['deposits.receive', 'deposits.status', 'deposits.settlements.store', 'deposits.settlements.destroy', 'deposits.use-for-rent'],
            ],
            'extra_income' => [
                'view' => ['extra-incomes.index', 'extra-incomes.invoice', 'extra-incomes.settlements.proof'],
                'create' => ['extra-incomes.create', 'extra-incomes.store'],
                'edit' => ['extra-incomes.edit', 'extra-incomes.update', 'extra-incomes.status'],
                'settle' => ['extra-incomes.settlements.store', 'extra-incomes.settlements.destroy'],
            ],
        ],

        'payments' => [
            'payments_overview' => [
                'view' => ['payments.overview'],
            ],
            'invoices' => [
                'view' => ['invoices.index', 'invoices.show'],
                'create' => ['contracts.invoices.store'],
                'void' => ['invoices.void'],
            ],
            'payments_received' => [
                'view' => ['payments.index', 'payments.show'],
                // Including the quick payment on a property's billing tab.
                'create' => ['payments.create', 'payments.store', 'properties.billing.store'],
                'status' => ['payments.update'],
            ],
            'rent_collections' => [
                'view' => ['rental-payments.index', 'rental-payments.show', 'rental-payments.proof'],
                'create' => ['rentals.payments.store'],
                'void' => ['rental-payments.void'],
            ],
            'cheques' => [
                'view' => ['cheques.index', 'cheques.image', 'cheques.images-pdf', 'cheques.settlement-proof', 'landlord-payments.index'],
                'schedule' => ['contracts.cheques.store', 'head-leases.cheques.store', 'amcs.cheques.store'],
                'edit' => ['cheques.update'],
                // Including settling a client contract cheque by cash or transfer, and handing it back.
                'status' => ['cheques.status', 'cheques.bulk-status', 'cheques.settle', 'cheques.reopen', 'cheques.replace', 'cheques.settle-otherwise', 'cheques.hand-back'],
            ],
            'maintenance_bills' => [
                'view' => ['maintenance-bills.index', 'maintenance-bills.voucher', 'maintenance.invoice', 'maintenance.proof'],
                'pay' => ['maintenance-bills.pay', 'maintenance-bills.unpay'],
            ],
            'salaries' => [
                'view' => ['salaries.index'],
            ],
            // The VAT within the money coming in and paid to landlords, and the day each year's was received or paid.
            'vat' => [
                'view' => ['vat.index'],
                'edit' => ['vat.update'],
            ],
            // Each meter's monthly electricity and water bill, on its own page and on a property's payments page.
            'utility_bills' => [
                'view' => ['utility-bills.index'],
                'pay' => ['utility-bills.store', 'utility-bills.pay', 'utility-bills.undo'],
            ],
            // Each property's money in and out, and the cash its camp boss hands over.
            'property_payments' => [
                // With the side menu's payments in pages, each property's section on a page of its own.
                'view' => ['properties.payments', 'property-payments.overall', 'property-payments.contract-cheques', 'property-payments.short-term-bank', 'property-payments.rent-and-cash', 'property-payments.property-income'],
                // Confirming the cash a camp boss hands over, and receiving an area manager's on its row.
                'confirm_cash' => ['properties.cash-handover.store', 'rental-payments.hand-over'],
                // Section 1: collecting, submitting, approving or cancelling the contract cheques; without it they are only shown.
                'contract_cheques' => [],
                // Section 2: approving or sending back short-term bank transfers, and approving or bouncing short-term cheques.
                'short_term_bank' => ['rental-payments.verify', 'rental-payments.send-back'],
                // Section 3: recording rent and extra payments due and submitting the short-term cheques collected.
                'unpaid_cash' => [],
            ],
            // The payments out tab of a property's payments page, one page per section: "view" shows the
            // section, "edit" lets the user work in it too; without "view" the section is left out.
            // Each also opens its page in the side menu, with that section for every property.
            'out_contract_cheques' => ['view' => ['property-payments.landlord-cheques'], 'edit' => []],
            'out_utilities' => ['view' => [], 'edit' => []],
            'out_bank' => ['view' => ['property-payments.bills-by-bank'], 'edit' => []],
            'out_cash' => ['view' => ['property-payments.bills-and-cash'], 'edit' => []],
            'out_expenses' => ['view' => ['property-payments.expenses'], 'edit' => []],
            // A property's expenses, such as electricity and water, added from its payments page.
            'other_payments' => [
                'view' => ['other-payments.receipt'],
                'create' => ['other-payments.create', 'other-payments.store'],
                'edit' => ['other-payments.edit', 'other-payments.update', 'other-payments.status'],
            ],
            // Money a property earns besides rent that counts as revenue, such as parking, added from its payments page.
            'property_income' => [
                'view' => ['property-incomes.receipt'],
                'create' => ['property-incomes.create', 'property-incomes.store'],
                'edit' => ['property-incomes.edit', 'property-incomes.update', 'property-incomes.status'],
            ],
        ],

        'staff' => [
            'staff' => [
                'view' => ['staff.index', 'staff.show'],
                'create' => ['staff.create', 'staff.store'],
                'edit' => ['staff.edit', 'staff.update'],
            ],
            'attendance' => [
                'view' => ['attendance.index'],
                'mark' => ['attendance.store'],
            ],
            'leave' => [
                'view' => ['leave.index', 'leave.show'],
                'manage' => ['leave.create', 'leave.store', 'leave.approve', 'leave.reject', 'leave.cancel'],
            ],
            'payroll' => [
                'view' => ['payroll.index', 'payroll.proof'],
                'manage' => ['payroll.store', 'payroll.pay-all', 'payroll.update', 'payroll.pay', 'payroll.unpay'],
            ],
        ],

        'maintenance' => [
            'maintenance' => [
                'view' => ['maintenance.index', 'maintenance.show', 'maintenance.invoice', 'maintenance.proof'],
                'create' => ['maintenance.create', 'maintenance.store'],
                'edit' => ['maintenance.edit', 'maintenance.update', 'maintenance.status'],
            ],
        ],

        'reports' => $reportPages,

        'configuration' => [
            'company_profile' => [
                'view' => ['configuration.company'],
                'edit' => ['configuration.company.update'],
            ],
            // The built-in types are shared by every company; super admins add their company's own (see LookupTypeRequest).
            'maintenance_statuses' => ['view' => ['configuration.maintenance-statuses', 'configuration.maintenance-statuses.create', 'configuration.maintenance-statuses.edit', 'configuration.maintenance-statuses.store', 'configuration.maintenance-statuses.update', 'configuration.maintenance-statuses.destroy']],
            'maintenance_categories' => ['view' => ['configuration.maintenance-categories', 'configuration.maintenance-categories.create', 'configuration.maintenance-categories.edit', 'configuration.maintenance-categories.store', 'configuration.maintenance-categories.update', 'configuration.maintenance-categories.destroy']],
            'cheque_statuses' => ['view' => ['configuration.cheque-statuses', 'configuration.cheque-statuses.create', 'configuration.cheque-statuses.edit', 'configuration.cheque-statuses.store', 'configuration.cheque-statuses.update', 'configuration.cheque-statuses.destroy']],
            'staff_roles' => ['view' => ['configuration.staff-roles', 'configuration.staff-roles.create', 'configuration.staff-roles.edit', 'configuration.staff-roles.store', 'configuration.staff-roles.update', 'configuration.staff-roles.destroy']],
            'regional_offices' => [
                'view' => ['configuration.regional-offices'],
                'manage' => ['configuration.regional-offices.create', 'configuration.regional-offices.edit', 'configuration.regional-offices.store', 'configuration.regional-offices.update', 'configuration.regional-offices.destroy'],
            ],
            'users' => [
                'manage' => ['configuration.users', 'configuration.users.create', 'configuration.users.store', 'configuration.users.edit', 'configuration.users.update', 'configuration.users.active', 'configuration.users.staff'],
            ],
        ],
    ],

    /*
    | Pages a company can never lose, so someone can always sign in, see who
    | the company is and give out access.
    */
    'always_on' => ['company_profile', 'users'],

    /*
    | Signed-in routes that need no permission: the dashboard (which decides
    | for itself), each staff member's own page, help and support, and the profile.
    | Platform admin routes are gated on their own.
    */
    'open_routes' => ['dashboard', 'my.*', 'chat.*', 'help', 'help.*', 'support.*', 'profile.*', 'admin.*', 'verification.*', 'password.*', 'logout'],

    /*
    | Each role's permissions. "*" matches any part of a name, and a "!"
    | in front takes matches away again.
    */
    'roles' => [
        UserRole::SUPER_ADMIN => ['*'],

        UserRole::OFFICE_ADMIN => ['*'],

        UserRole::AREA_MANAGER => [
            ...$campWork,
            'rooms.create', 'shops.create', 'apartments.create', 'contracts.terminate',
            'cheques.schedule', 'report_receivables.view', 'property_payments.contract_cheques',
        ],

        UserRole::CAMP_BOSS => $campWork,
    ],

    /*
    | Pages about the whole company rather than its camps, kept from area
    | managers and camp bosses whatever is chosen for them: their figures
    | would reach past the user's camps.
    */
    'company_wide' => [
        'month_download', 'payments_overview', 'report_payments', 'report_income', 'report_standard', 'report_vat', 'report_summary', 'report_contracts',
        'company_profile', 'maintenance_statuses', 'maintenance_categories', 'cheque_statuses', 'staff_roles',
        'regional_offices', 'users',
    ],

    /*
    | What a role never gets, whatever is ticked for the user: a camp boss
    | hands the cash over, so never confirms receiving it.
    */
    'never_for_role' => [
        UserRole::CAMP_BOSS => ['property_payments.confirm_cash'],
    ],

    /*
    | Company accounts without a role (made before roles existed) keep the
    | access they always had: everything but confirming cash handovers and
    | giving out access, which were always the super admin's.
    */
    'without_role' => ['*', '!property_payments.confirm_cash', '!property_payments.short_term_bank', '!users.*'],

    /*
    | A staff member's sign-in: its access level decides the staff pages, and
    | "uses the rest of the app" adds everything else the role would not.
    */
    'staff_access' => [
        'self' => [],
        'supervisor' => ['staff.view', 'attendance.*', 'leave.view', 'payroll.view', 'salaries.view', 'report_salaries.view'],
        'admin' => ['staff.*', 'attendance.*', 'leave.*', 'payroll.*', 'salaries.view', 'report_salaries.view', 'regional_offices.*'],
    ],

    'app_access' => [
        '*',
        '!staff.*', '!attendance.*', '!leave.*', '!payroll.*', '!salaries.*', '!report_salaries.*', '!regional_offices.manage',
        '!property_payments.confirm_cash', '!property_payments.short_term_bank', '!users.*',
    ],

];
