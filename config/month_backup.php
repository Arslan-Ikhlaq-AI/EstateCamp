<?php

/*
|--------------------------------------------------------------------------
| The backup inside a month's download
|--------------------------------------------------------------------------
|
| What a month's zip keeps of each table so it can be imported again (see
| PacksMonthBackup and RestoresMonthBackup). Tables are in the order they
| are put back: a record comes after everything it points at. References
| are read from the database's own foreign keys.
|
| What goes in:
|   all     every record of the company, for what a month's records point at
|   dates   records with one of these days in the month
|   during  records in force on any day of the month: first and last day
|   with    records of a parent that is in, by its column or morph name
|   Records added or changed in the month always go in, and so does
|   everything a record points at, except by a column named in `loose`.
|
| How a record is recognised when it is put back:
|   same    with the moment it was added, what tells it from its neighbours
|   match   sets of columns that mean the same real thing, however it came in
|   number  document numbers, given "-R" when another record has taken them
|   token   a link's secret, made anew when another record has it
|   set     the parent whose records are one list: a list is taken whole
|           from the newer side, so a line or cheque removed since does not
|           come back beside the one that took its place
|
| `files` are the columns holding a file: its disk, and the folder it is put
| back in. `list` is a configuration list, whose built-in entries are found
| by slug and never changed. `group` is the line of the import's summary the
| records are counted on.
*/

$private = fn (string $folder): array => ['disk' => 'local', 'folder' => $folder];
$public = fn (string $folder): array => ['disk' => 'public', 'folder' => $folder];
$list = ['list' => true, 'match' => [['slug']], 'number' => ['slug', 'name']];
$photos = ['front_image_path' => $private('cheques'), 'back_image_path' => $private('cheques')];

return [

    'version' => 1,

    // The folder in the zip that holds the backup.
    'folder' => 'EstateCamp backup - do not change',

    // The only kinds of file put back, by what is in them.
    'file_types' => ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'],

    'tables' => [
        'property_types' => $list,
        'room_types' => $list,
        'maintenance_categories' => [...$list, 'all' => true],
        'maintenance_statuses' => [...$list, 'all' => true],
        'cheque_statuses' => [...$list, 'all' => true],
        'staff_roles' => [...$list, 'all' => true],

        'regional_offices' => ['group' => 'properties', 'all' => true, 'same' => ['name'], 'match' => [['name']]],
        'landlords' => ['group' => 'clients', 'all' => true, 'same' => ['name'], 'match' => [['name', 'phone'], ['name', 'email']]],
        'clients' => ['group' => 'clients', 'all' => true, 'same' => ['name'], 'match' => [['id_type', 'id_number'], ['name', 'phone'], ['name', 'email']]],
        'properties' => ['group' => 'properties', 'all' => true, 'same' => ['name'], 'match' => [['code', 'name']], 'number' => ['code'], 'files' => ['cover_image_url' => $public('properties/covers')]],
        'rooms' => ['group' => 'units', 'all' => true, 'same' => ['property_id', 'room_number'], 'match' => [['property_id', 'room_number']]],
        'shops' => ['group' => 'units', 'all' => true, 'same' => ['property_id', 'shop_number'], 'match' => [['property_id', 'shop_number']]],
        'apartments' => ['group' => 'units', 'all' => true, 'same' => ['property_id', 'apartment_number'], 'match' => [['property_id', 'apartment_number']]],
        'room_attachments' => ['group' => 'documents', 'with' => ['room_id'], 'same' => ['room_id', 'sort_order', 'original_name'], 'files' => ['file_url' => $public('rooms'), 'thumbnail_url' => $public('rooms')]],
        'utility_meters' => ['all' => true, 'same' => ['property_id', 'meter_number'], 'match' => [['property_id', 'kind', 'meter_number']]],

        'head_leases' => [
            'group' => 'contracts', 'during' => ['possession_start_date', 'possession_end_date'], 'loose' => ['renewed_from_id'], 'same' => ['property_id', 'landlord_id', 'start_date'], 'number' => ['lease_number'],
            'files' => ['deposit_front_image_path' => $private('head-leases'), 'deposit_back_image_path' => $private('head-leases')],
        ],
        'property_documents' => ['group' => 'documents', 'with' => ['property_id'], 'loose' => ['head_lease_id'], 'same' => ['property_id', 'document_type', 'title'], 'files' => ['file_url' => $public('properties')]],
        'contracts' => ['group' => 'contracts', 'during' => ['start_date', 'end_date'], 'loose' => ['renewed_from_id'], 'same' => ['client_id', 'start_date'], 'number' => ['contract_number']],
        'contract_lines' => ['with' => ['contract_id'], 'set' => 'contract_id', 'same' => ['contract_id', 'unit_type', 'room_id', 'apartment_id', 'shop_id']],
        'contract_documents' => ['group' => 'documents', 'with' => ['contract_id'], 'same' => ['contract_id', 'document_type', 'title'], 'files' => ['file_url' => $public('contracts')]],
        'contract_notices' => ['with' => ['contract_id'], 'same' => ['contract_id'], 'token' => 'token'],
        'room_rentals' => ['group' => 'contracts', 'during' => ['start_date', 'moved_out_on'], 'same' => ['client_id', 'property_id', 'start_date'], 'number' => ['rental_number']],
        'room_rental_rooms' => ['with' => ['room_rental_id'], 'set' => 'room_rental_id', 'match' => [['room_rental_id', 'room_id']]],
        'room_rental_apartments' => ['with' => ['room_rental_id'], 'set' => 'room_rental_id', 'match' => [['room_rental_id', 'apartment_id']]],
        'room_rental_shops' => ['with' => ['room_rental_id'], 'set' => 'room_rental_id', 'match' => [['room_rental_id', 'shop_id']]],
        'occupants' => ['group' => 'clients', 'with' => ['contract_id', 'room_rental_id'], 'same' => ['full_name', 'contract_id', 'room_rental_id']],

        'maintenance_contracts' => ['group' => 'contracts', 'during' => ['start_date', 'end_date'], 'loose' => ['renewed_from_id'], 'same' => ['property_id', 'service', 'start_date'], 'number' => ['contract_number'], 'files' => ['document_path' => $private('amcs')]],
        'maintenance_visits' => ['group' => 'maintenance', 'with' => ['maintenance_contract_id'], 'same' => ['maintenance_contract_id', 'scheduled_on'], 'files' => ['report_path' => $private('amcs')]],
        'maintenance_jobs' => [
            'group' => 'maintenance', 'during' => ['reported_on', 'completed_on'], 'dates' => ['paid_on'], 'same' => ['property_id', 'title'], 'number' => ['job_number', 'voucher_number'],
            'files' => ['invoice_path' => $private('maintenance'), 'payment_front_image_path' => $private('maintenance'), 'payment_back_image_path' => $private('maintenance')],
        ],
        'maintenance_job_updates' => ['with' => ['maintenance_job_id'], 'same' => ['maintenance_job_id', 'maintenance_status_id']],

        'staff_members' => ['group' => 'staff', 'all' => true, 'same' => ['full_name'], 'match' => [['employee_number', 'full_name'], ['email', 'full_name']], 'number' => ['employee_number']],
        'staff_leaves' => ['group' => 'staff', 'during' => ['starts_on', 'ends_on'], 'same' => ['staff_member_id', 'starts_on']],
        'staff_attendances' => ['group' => 'staff', 'dates' => ['work_date'], 'same' => ['staff_member_id', 'work_date'], 'match' => [['staff_member_id', 'work_date']]],
        'salary_payments' => ['group' => 'salaries', 'dates' => ['period'], 'same' => ['staff_member_id', 'period'], 'match' => [['staff_member_id', 'period']]],
        'salary_payouts' => ['group' => 'salaries', 'dates' => ['paid_on'], 'with' => ['salary_payment_id'], 'same' => ['salary_payment_id', 'amount'], 'files' => ['proof_path' => $private('salary-payouts')]],

        'cheques' => [
            'group' => 'cheques', 'dates' => ['cheque_date', 'handed_over_on', 'deposited_on', 'cleared_on', 'bounced_on', 'settled_on'], 'with' => ['chequeable'], 'set' => 'chequeable', 'loose' => ['replaces_id'],
            'same' => ['chequeable_type', 'chequeable_id', 'purpose', 'sequence'], 'files' => [...$photos, 'settlement_proof_path' => $private('cheques')],
        ],
        'cheque_updates' => ['with' => ['cheque_id'], 'same' => ['cheque_id', 'cheque_status_id']],

        'commissions' => ['group' => 'extra_payments', 'dates' => ['received_on'], 'with' => ['agreement'], 'same' => ['agreement_type', 'agreement_id'], 'match' => [['agreement_type', 'agreement_id']], 'number' => ['commission_number'], 'files' => $photos],
        'deposits' => ['group' => 'extra_payments', 'dates' => ['received_on'], 'with' => ['agreement'], 'same' => ['agreement_type', 'agreement_id'], 'match' => [['agreement_type', 'agreement_id']], 'number' => ['deposit_number'], 'files' => $photos],
        'extra_incomes' => ['group' => 'extra_payments', 'dates' => ['received_on'], 'same' => ['property_id', 'title', 'amount'], 'number' => ['income_number'], 'files' => ['invoice_path' => $private('extra-incomes')]],
        'property_incomes' => ['group' => 'payments', 'dates' => ['received_on'], 'same' => ['property_id', 'title', 'amount'], 'number' => ['income_number'], 'files' => ['receipt_path' => $private('property-incomes')]],
        'other_payments' => ['group' => 'expenses', 'dates' => ['payment_date', 'billing_month'], 'same' => ['property_id', 'title', 'amount'], 'number' => ['payment_number'], 'files' => ['receipt_path' => $private('other-payments')]],
        'payments' => ['group' => 'payments', 'dates' => ['received_on'], 'with' => ['contract_id'], 'same' => ['client_id', 'received_on', 'amount'], 'number' => ['payment_number']],
        'rental_payments' => ['group' => 'payments', 'dates' => ['paid_on', 'voided_on'], 'with' => ['room_rental_id'], 'same' => ['room_rental_id', 'paid_on', 'amount', 'purpose'], 'number' => ['receipt_number'], 'files' => ['proof_image_path' => $private('rental-payments')]],
        'cash_handovers' => ['group' => 'payments', 'all' => true, 'same' => ['property_id', 'due', 'received']],
        'settlements' => ['group' => 'extra_payments', 'dates' => ['settled_on'], 'with' => ['settleable'], 'same' => ['settleable_type', 'settleable_id', 'type', 'amount'], 'files' => ['front_image_path' => $private('settlements'), 'back_image_path' => $private('settlements')]],
        'invoices' => ['group' => 'invoices', 'dates' => ['issue_date'], 'with' => ['contract_id', 'billable'], 'same' => ['client_id', 'kind', 'period_start', 'total'], 'number' => ['invoice_number']],
        'invoice_items' => ['with' => ['invoice_id'], 'set' => 'invoice_id', 'loose' => ['contract_line_id'], 'same' => ['invoice_id', 'description', 'amount']],
        'payment_allocations' => ['with' => ['payment_id', 'invoice_id'], 'set' => 'payment_id', 'match' => [['payment_id', 'invoice_id']]],
        'vat_entries' => ['group' => 'vat', 'dates' => ['counts_on'], 'with' => ['source'], 'set' => 'source', 'match' => [['source_type', 'source_id', 'year_number']]],

        'quotation_types' => ['group' => 'documents', 'all' => true, 'same' => ['name'], 'match' => [['name']], 'html' => ['template_html']],
        'quotations' => ['group' => 'documents', 'same' => ['name'], 'number' => ['quotation_number'], 'html' => ['content_html']],
        'quotation_sends' => ['with' => ['quotation_id'], 'same' => ['quotation_id', 'recipient_name'], 'token' => 'token', 'html' => ['snapshot_html'], 'files' => ['pdf_path' => $private('quotations')]],
    ],

    /*
    | A company's tables that stay out: sign-ins and secrets, talk between
    | people, and the app's own notes. A test checks that every table of a
    | company is either here or above.
    */
    'left_out' => ['users', 'whatsapp_accounts', 'chat_conversations', 'support_tickets', 'month_downloads', 'month_imports', 'month_import_links', 'agent_conversations', 'assistant_questions', 'assistant_tool_calls', 'assistant_drafts'],

];
