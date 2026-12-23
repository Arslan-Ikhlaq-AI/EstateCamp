<?php

use App\Http\Controllers\Admin\AssistantSettingsController as AdminAssistantSettingsController;
use App\Http\Controllers\Admin\CompanyController as AdminCompanyController;
use App\Http\Controllers\Admin\DashboardController as AdminDashboardController;
use App\Http\Controllers\Admin\DemoRequestController as AdminDemoRequestController;
use App\Http\Controllers\Admin\MonthImportController as AdminMonthImportController;
use App\Http\Controllers\Admin\SupportTicketController as AdminSupportTicketController;
use App\Http\Controllers\AgreementMoneyController;
use App\Http\Controllers\AnalyzeController;
use App\Http\Controllers\ApartmentController;
use App\Http\Controllers\AssistantController;
use App\Http\Controllers\AssistantKeyController;
use App\Http\Controllers\ChatController;
use App\Http\Controllers\ChequeController;
use App\Http\Controllers\ChequeStatusController;
use App\Http\Controllers\ClientController;
use App\Http\Controllers\CompanyOnboardingController;
use App\Http\Controllers\CompanyProfileController;
use App\Http\Controllers\CompanyUserController;
use App\Http\Controllers\ContractController;
use App\Http\Controllers\ContractNoticeAnswerController;
use App\Http\Controllers\ContractNoticeController;
use App\Http\Controllers\ContractReportController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\ExtraIncomeController;
use App\Http\Controllers\ExtraPaymentController;
use App\Http\Controllers\HeadLeaseController;
use App\Http\Controllers\HelpController;
use App\Http\Controllers\IncomeReportController;
use App\Http\Controllers\IndividualController;
use App\Http\Controllers\InvoiceController;
use App\Http\Controllers\LandlordController;
use App\Http\Controllers\MaintenanceBillController;
use App\Http\Controllers\MaintenanceCategoryController;
use App\Http\Controllers\MaintenanceContractController;
use App\Http\Controllers\MaintenanceJobController;
use App\Http\Controllers\MaintenanceReportController;
use App\Http\Controllers\MaintenanceStatusController;
use App\Http\Controllers\MaintenanceVisitController;
use App\Http\Controllers\MonthDownloadController;
use App\Http\Controllers\MyLeaveController;
use App\Http\Controllers\OccupancyReportController;
use App\Http\Controllers\OccupantController;
use App\Http\Controllers\OnboardingEmailCodeController;
use App\Http\Controllers\OtherPaymentController;
use App\Http\Controllers\PaymentController;
use App\Http\Controllers\PaymentOverviewController;
use App\Http\Controllers\PaymentReportController;
use App\Http\Controllers\PayrollController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\PropertyBillingController;
use App\Http\Controllers\PropertyCashHandoverController;
use App\Http\Controllers\PropertyController;
use App\Http\Controllers\PropertyIncomeController;
use App\Http\Controllers\PropertyPaymentController;
use App\Http\Controllers\PropertyPaymentSectionController;
use App\Http\Controllers\QuotationController;
use App\Http\Controllers\QuotationSendController;
use App\Http\Controllers\QuotationTypeController;
use App\Http\Controllers\QuotationWhatsappController;
use App\Http\Controllers\ReceivablesReportController;
use App\Http\Controllers\RegionalOfficeController;
use App\Http\Controllers\RentalPaymentController;
use App\Http\Controllers\RoomAllocationController;
use App\Http\Controllers\RoomController;
use App\Http\Controllers\RoomRentalController;
use App\Http\Controllers\SalaryPaymentController;
use App\Http\Controllers\SalaryReportController;
use App\Http\Controllers\SettlementController;
use App\Http\Controllers\ShopController;
use App\Http\Controllers\StaffAttendanceController;
use App\Http\Controllers\StaffLeaveController;
use App\Http\Controllers\StaffMemberController;
use App\Http\Controllers\StaffPortalController;
use App\Http\Controllers\StaffRoleController;
use App\Http\Controllers\StandardReportController;
use App\Http\Controllers\SummaryReportController;
use App\Http\Controllers\SupportTicketController;
use App\Http\Controllers\TenantContractController;
use App\Http\Controllers\UnitMoveController;
use App\Http\Controllers\UtilityBillController;
use App\Http\Controllers\VatController;
use App\Http\Controllers\VatReportController;
use App\Models\Company;
use App\Models\MaintenanceContract;
use Illuminate\Foundation\Http\Middleware\HandlePrecognitiveRequests;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/', function (Request $request) {
    return redirect()->route($request->user() ? 'dashboard' : 'login');
});

// Signing a new company up, linked from the marketing site. Each step is checked
// through Precognition before the next opens; the final submit is limited per hour.
Route::get('get-started', [CompanyOnboardingController::class, 'create'])->name('onboarding.create');
Route::post('get-started', [CompanyOnboardingController::class, 'store'])
    ->middleware([HandlePrecognitiveRequests::class, 'throttle:onboarding'])
    ->name('onboarding.store');

// The code that proves the company's email while it signs up.
Route::post('get-started/email-code', [OnboardingEmailCodeController::class, 'store'])
    ->middleware('throttle:onboarding-email-code')
    ->name('onboarding.email-code.store');
Route::post('get-started/email-code/verify', [OnboardingEmailCodeController::class, 'verify'])
    ->middleware('throttle:20,1')
    ->name('onboarding.email-code.verify');

// The Terms of Service a company accepts at sign-up, for the marketing site and emails to link to.
Route::inertia('terms', 'Legal/Terms', ['version' => Company::TERMS_VERSION])->name('terms');

// A company's own sign-in address: the sign-in page, under the company's name.
Route::get('w/{company:slug}', fn (Company $company) => to_route('login', ['workspace' => $company->slug]))->name('workspace');

// A quotation's PDF, opened by the customer from the link they were sent, without signing in.
Route::get('q/{token}', [QuotationSendController::class, 'open'])->where('token', '[A-Za-z0-9]{40}')->middleware('throttle:60,1')->name('quotations.public');

// Where a client answers the email about their contract ending, without signing in.
Route::controller(ContractNoticeAnswerController::class)->prefix('contract-renewal/{token}')->where(['token' => '[A-Za-z0-9]{40}'])->group(function () {
    Route::get('/', 'show')->middleware('throttle:60,1')->name('contract-notices.show');
    Route::post('/', 'store')->middleware('throttle:20,1')->name('contract-notices.store');
});

// Everything a signed-in user opens. Each route is refused to anyone without
// a permission that opens it, as config/permissions.php lists them.
Route::middleware(['auth', 'verified', 'permission'])->group(function () {
    // Anyone who may not see the dashboard is sent on from here to a page they may open.
    Route::get('/dashboard', DashboardController::class)->name('dashboard');
    Route::get('month-download/{month}', MonthDownloadController::class)->where('month', '\d{4}-(0[1-9]|1[0-2])')->name('month-download');

    // Each staff member's own attendance and pay.
    Route::get('my', [StaffPortalController::class, 'index'])->name('my.index');
    Route::get('my/attendance', [StaffPortalController::class, 'attendance'])->name('my.attendance');
    Route::post('my/check-in', [StaffPortalController::class, 'checkIn'])->name('my.check-in');
    Route::post('my/check-out', [StaffPortalController::class, 'checkOut'])->name('my.check-out');
    Route::get('my/leave', [MyLeaveController::class, 'index'])->name('my.leave');
    Route::get('my/leave/create', [MyLeaveController::class, 'create'])->name('my.leave.create');
    Route::post('my/leave', [MyLeaveController::class, 'store'])->name('my.leave.store');
    Route::post('my/leave/{staffLeave}/cancel', [MyLeaveController::class, 'cancel'])->whereNumber('staffLeave')->name('my.leave.cancel');

    // Staff: everyone the company employs, their daily attendance and their monthly salaries.
    Route::resource('staff', StaffMemberController::class)->only(['index', 'show'])->parameters(['staff' => 'staffMember'])->whereNumber('staffMember');
    Route::get('attendance', [StaffAttendanceController::class, 'index'])->name('attendance.index');
    Route::post('attendance', [StaffAttendanceController::class, 'store'])->name('attendance.store');
    Route::get('payroll', [PayrollController::class, 'index'])->name('payroll.index');
    Route::get('payroll/{salaryPayment}/payouts/{salaryPayout}/proof', [PayrollController::class, 'proof'])->whereNumber(['salaryPayment', 'salaryPayout'])->name('payroll.proof');
    // Salaries across months, as payments, for the payments section.
    Route::get('salaries', [SalaryPaymentController::class, 'index'])->name('salaries.index');
    Route::get('reports/salaries', [SalaryReportController::class, 'index'])->name('reports.salaries');
    Route::get('reports/salaries/download', [SalaryReportController::class, 'download'])->name('reports.salaries.download');
    Route::resource('staff', StaffMemberController::class)->only(['create', 'store', 'edit', 'update'])->parameters(['staff' => 'staffMember'])->whereNumber('staffMember');
    Route::post('payroll', [PayrollController::class, 'store'])->name('payroll.store');
    Route::post('payroll/pay', [PayrollController::class, 'payAll'])->name('payroll.pay-all');
    Route::put('payroll/{salaryPayment}', [PayrollController::class, 'update'])->whereNumber('salaryPayment')->name('payroll.update');
    Route::post('payroll/{salaryPayment}/pay', [PayrollController::class, 'pay'])->whereNumber('salaryPayment')->name('payroll.pay');
    Route::post('payroll/{salaryPayment}/unpay', [PayrollController::class, 'unpay'])->whereNumber('salaryPayment')->name('payroll.unpay');
    Route::delete('payroll/{salaryPayment}/payouts/{salaryPayout}/bonus', [PayrollController::class, 'removeBonus'])->whereNumber(['salaryPayment', 'salaryPayout'])->name('payroll.bonus.destroy');

    // Leave: staff requests to approve as paid or unpaid, and leave given without one.
    Route::controller(StaffLeaveController::class)->group(function () {
        Route::get('leave', 'index')->name('leave.index');
        Route::get('leave/create', 'create')->name('leave.create');
        Route::post('leave', 'store')->name('leave.store');
        Route::get('leave/{staffLeave}', 'show')->whereNumber('staffLeave')->name('leave.show');
        Route::post('leave/{staffLeave}/approve', 'approve')->whereNumber('staffLeave')->name('leave.approve');
        Route::post('leave/{staffLeave}/reject', 'reject')->whereNumber('staffLeave')->name('leave.reject');
        Route::post('leave/{staffLeave}/cancel', 'cancel')->whereNumber('staffLeave')->name('leave.cancel');
    });
    Route::post('configuration/regional-offices', [RegionalOfficeController::class, 'store'])->name('configuration.regional-offices.store');
    Route::put('configuration/regional-offices/{regionalOffice}', [RegionalOfficeController::class, 'update'])->name('configuration.regional-offices.update');
    Route::delete('configuration/regional-offices/{regionalOffice}', [RegionalOfficeController::class, 'destroy'])->name('configuration.regional-offices.destroy');

    // How each property earns over a period, charted, and one chart again for dates of its own.
    Route::get('analyze', AnalyzeController::class)->name('analyze');
    Route::get('analyze/{section}', [AnalyzeController::class, 'chart'])->whereIn('section', AnalyzeController::SECTIONS)->name('analyze.chart');

    Route::resource('properties', PropertyController::class)->except(['destroy'])->whereNumber('property');
    Route::get('properties/{property}/allocation', [RoomAllocationController::class, 'show'])->whereNumber('property')->name('properties.allocation');
    Route::post('properties/{property}/allocation/move', [UnitMoveController::class, 'store'])->whereNumber('property')->name('properties.allocation.move');
    Route::post('properties/{property}/billing', [PropertyBillingController::class, 'store'])->whereNumber('property')->name('properties.billing.store');
    Route::get('properties/{property}/tenant-contracts', [TenantContractController::class, 'show'])->whereNumber('property')->name('properties.tenant-contracts');
    Route::get('properties/{property}/payments', [PropertyPaymentController::class, 'show'])->whereNumber('property')->name('properties.payments');
    // Each kind of property payment on a page of its own, property by property, from the side menu.
    Route::get('property-payments', [PropertyPaymentSectionController::class, 'overall'])->name('property-payments.overall');
    foreach (array_keys(PropertyPaymentSectionController::SECTIONS) as $section) {
        Route::get("property-payments/{$section}", [PropertyPaymentSectionController::class, 'show'])->defaults('section', $section)->name("property-payments.{$section}");
    }
    Route::get('utility-bills', [UtilityBillController::class, 'index'])->name('utility-bills.index');
    Route::post('utility-bills/pay', [UtilityBillController::class, 'payMany'])->name('utility-bills.pay');
    Route::post('properties/{property}/utility-bills', [UtilityBillController::class, 'store'])->whereNumber('property')->name('utility-bills.store');
    Route::post('utility-bills/{otherPayment}/undo', [UtilityBillController::class, 'undo'])->whereNumber('otherPayment')->name('utility-bills.undo');
    Route::post('properties/{property}/cash-handover', [PropertyCashHandoverController::class, 'store'])->whereNumber('property')->name('properties.cash-handover.store');

    // One-off payments for a property, such as a permit fee, added from its payments page.
    Route::resource('other-payments', OtherPaymentController::class)->only(['create', 'store', 'edit', 'update'])->parameters(['other-payments' => 'otherPayment'])->whereNumber('otherPayment');
    Route::post('other-payments/{otherPayment}/status', [OtherPaymentController::class, 'changeStatus'])->whereNumber('otherPayment')->name('other-payments.status');
    Route::get('other-payments/{otherPayment}/receipt', [OtherPaymentController::class, 'receipt'])->whereNumber('otherPayment')->name('other-payments.receipt');
    Route::resource('property-incomes', PropertyIncomeController::class)->only(['create', 'store', 'edit', 'update'])->parameters(['property-incomes' => 'propertyIncome'])->whereNumber('propertyIncome');
    Route::post('property-incomes/{propertyIncome}/status', [PropertyIncomeController::class, 'changeStatus'])->whereNumber('propertyIncome')->name('property-incomes.status');
    Route::get('property-incomes/{propertyIncome}/receipt', [PropertyIncomeController::class, 'receipt'])->whereNumber('propertyIncome')->name('property-incomes.receipt');

    // Extra payments: commissions, deposits and extra income, kept out of payments, revenue and reports.
    Route::get('extra-payments', ExtraPaymentController::class)->name('extra-payments.index');

    foreach (['commissions' => 'commission', 'deposits' => 'deposit'] as $uri => $kind) {
        Route::controller(AgreementMoneyController::class)->group(function () use ($uri, $kind) {
            Route::get($uri, 'index')->defaults('kind', $kind)->name("{$uri}.index");
            Route::post("{$uri}/{record}/receive", 'receive')->defaults('kind', $kind)->whereNumber('record')->name("{$uri}.receive");
            Route::post("{$uri}/{record}/status", 'changeStatus')->defaults('kind', $kind)->whereNumber('record')->name("{$uri}.status");
            Route::get("{$uri}/{record}/proof/{side}", 'proof')->defaults('kind', $kind)->whereNumber('record')->whereIn('side', ['front', 'back'])->name("{$uri}.proof");
        });
    }

    foreach (['commissions' => 'commission', 'deposits' => 'deposit', 'extra-incomes' => 'extra_income'] as $uri => $kind) {
        Route::controller(SettlementController::class)->group(function () use ($uri, $kind) {
            Route::post("{$uri}/{record}/settlements", 'store')->defaults('kind', $kind)->whereNumber('record')->name("{$uri}.settlements.store");
            Route::delete("{$uri}/{record}/settlements/{settlement}", 'destroy')->defaults('kind', $kind)->whereNumber(['record', 'settlement'])->name("{$uri}.settlements.destroy");
            Route::get("{$uri}/{record}/settlements/{settlement}/proof/{side}", 'proof')->defaults('kind', $kind)->whereNumber(['record', 'settlement'])->whereIn('side', ['front', 'back'])->name("{$uri}.settlements.proof");
        });
    }

    // A security deposit used for the last rent of its contract or short-term rental.
    Route::post('deposits/{record}/use-for-rent', [SettlementController::class, 'useForRent'])->defaults('kind', 'deposit')->whereNumber('record')->name('deposits.use-for-rent');

    // Extra income for a property besides rent, such as an internet or washing machine provider's share.
    Route::resource('extra-incomes', ExtraIncomeController::class)->only(['index', 'create', 'store', 'edit', 'update'])->parameters(['extra-incomes' => 'extraIncome'])->whereNumber('extraIncome');
    Route::post('extra-incomes/{extraIncome}/status', [ExtraIncomeController::class, 'changeStatus'])->whereNumber('extraIncome')->name('extra-incomes.status');
    Route::get('extra-incomes/{extraIncome}/invoice', [ExtraIncomeController::class, 'invoice'])->whereNumber('extraIncome')->name('extra-incomes.invoice');

    // VAT: what was collected with the money coming in and paid to landlords, and when.
    Route::get('vat', [VatController::class, 'index'])->name('vat.index');
    Route::put('vat/{vatEntry}', [VatController::class, 'update'])->whereNumber('vatEntry')->name('vat.update');
    Route::resource('rooms', RoomController::class)->except(['destroy']);
    Route::resource('apartments', ApartmentController::class)->except(['destroy']);
    Route::resource('shops', ShopController::class)->except(['destroy']);

    // Leasing: what the company rents from landlords, and what clients rent from it.
    Route::resource('landlords', LandlordController::class)->except(['destroy']);
    Route::resource('head-leases', HeadLeaseController::class)->except(['destroy']);
    Route::post('head-leases/{head_lease}/cheques', [ChequeController::class, 'scheduleLease'])->name('head-leases.cheques.store');
    Route::get('head-leases/{head_lease}/deposit/{side}', [HeadLeaseController::class, 'depositImage'])->whereIn('side', ['front', 'back'])->name('head-leases.deposit-image');
    // Landlord instalments became issued cheques; the old address opens them in the cheque register.
    Route::redirect('landlord-payments', '/cheques?direction[]=issued')->name('landlord-payments.index');
    Route::resource('clients', ClientController::class)->except(['destroy']);
    // Individuals: the people who rent rooms themselves, as a list of their own beside the companies.
    // Each can be put on a contract or short-term rental, up to the people it is for.
    Route::get('individuals', [IndividualController::class, 'index'])->name('individuals.index');
    Route::resource('contracts', ContractController::class)->except(['destroy']);
    Route::post('contracts/{contract}/activate', [ContractController::class, 'activate'])->name('contracts.activate');
    Route::post('contracts/{contract}/terminate', [ContractController::class, 'terminate'])->name('contracts.terminate');
    Route::post('contracts/{contract}/renew', [ContractController::class, 'renew'])->name('contracts.renew');
    Route::post('contracts/{contract}/notices', [ContractNoticeController::class, 'store'])->middleware('throttle:30,1')->name('contracts.notices.store');
    Route::post('contracts/{contract}/notices/link', [ContractNoticeController::class, 'link'])->middleware('throttle:30,1')->name('contracts.notices.link');
    Route::post('contracts/{contract}/notices/answer', [ContractNoticeController::class, 'answer'])->name('contracts.notices.answer');
    Route::post('contracts/{contract}/invoices', [InvoiceController::class, 'store'])->name('contracts.invoices.store');
    Route::post('contracts/{contract}/cheques', [ChequeController::class, 'scheduleContract'])->name('contracts.cheques.store');
    Route::get('invoices', [InvoiceController::class, 'index'])->name('invoices.index');
    Route::get('invoices/{invoice}', [InvoiceController::class, 'show'])->name('invoices.show');
    Route::post('invoices/{invoice}/void', [InvoiceController::class, 'void'])->name('invoices.void');
    // Payments: every movement of money in one overview, then each kind on its own page.
    Route::get('payments/overview', PaymentOverviewController::class)->name('payments.overview');
    Route::resource('payments', PaymentController::class)->only(['index', 'create', 'store', 'show', 'update'])->whereNumber('payment');

    // Occupants: the people living under contracts and short-term rentals; nobody checks in.
    Route::resource('occupants', OccupantController::class)->except(['show'])->whereNumber('occupant');
    Route::put('occupants/{occupant}/agreement', [OccupantController::class, 'place'])->whereNumber('occupant')->name('occupants.place');

    // Short-term rentals: whole rooms rented without a contract, and their receipts.
    Route::resource('rentals', RoomRentalController::class)->except(['destroy'])->parameters(['rentals' => 'roomRental'])->whereNumber('roomRental');
    Route::post('rentals/{roomRental}/end', [RoomRentalController::class, 'end'])->whereNumber('roomRental')->name('rentals.end');
    Route::post('rentals/{roomRental}/payments', [RentalPaymentController::class, 'store'])->whereNumber('roomRental')->name('rentals.payments.store');
    Route::get('rental-payments', [RentalPaymentController::class, 'index'])->name('rental-payments.index');
    Route::get('rental-payments/{rentalPayment}', [RentalPaymentController::class, 'show'])->whereNumber('rentalPayment')->name('rental-payments.show');
    Route::get('rental-payments/{rentalPayment}/proof', [RentalPaymentController::class, 'proof'])->whereNumber('rentalPayment')->name('rental-payments.proof');
    Route::post('rental-payments/{rentalPayment}/void', [RentalPaymentController::class, 'void'])->whereNumber('rentalPayment')->name('rental-payments.void');
    Route::post('rental-payments/{rentalPayment}/verify', [RentalPaymentController::class, 'verify'])->whereNumber('rentalPayment')->name('rental-payments.verify');
    Route::post('rental-payments/{rentalPayment}/send-back', [RentalPaymentController::class, 'sendBack'])->whereNumber('rentalPayment')->name('rental-payments.send-back');
    Route::post('rental-payments/{rentalPayment}/hand-over', [RentalPaymentController::class, 'handOver'])->whereNumber('rentalPayment')->name('rental-payments.hand-over');

    // Maintenance bills: paying vendors for finished work, with a voucher for each payment.
    Route::get('maintenance-bills', [MaintenanceBillController::class, 'index'])->name('maintenance-bills.index');
    Route::post('maintenance-bills/{maintenanceJob}/pay', [MaintenanceBillController::class, 'pay'])->whereNumber('maintenanceJob')->name('maintenance-bills.pay');
    Route::post('maintenance-bills/{maintenanceJob}/unpay', [MaintenanceBillController::class, 'unpay'])->whereNumber('maintenanceJob')->name('maintenance-bills.unpay');
    Route::get('maintenance-bills/{maintenanceJob}/voucher', [MaintenanceBillController::class, 'voucher'])->whereNumber('maintenanceJob')->name('maintenance-bills.voucher');

    // Cheques: the main record of money moving under contracts and head leases.
    Route::get('cheques', [ChequeController::class, 'index'])->name('cheques.index');
    Route::post('cheques/status', [ChequeController::class, 'bulkStatus'])->name('cheques.bulk-status');
    Route::put('cheques/{cheque}', [ChequeController::class, 'update'])->name('cheques.update');
    Route::post('cheques/{cheque}/status', [ChequeController::class, 'changeStatus'])->name('cheques.status');
    Route::post('cheques/{cheque}/settle', [ChequeController::class, 'settle'])->name('cheques.settle');
    Route::post('cheques/{cheque}/settle-otherwise', [ChequeController::class, 'settleOtherwise'])->name('cheques.settle-otherwise');
    Route::post('cheques/{cheque}/hand-back', [ChequeController::class, 'handBack'])->name('cheques.hand-back');
    Route::get('cheques/{cheque}/settlement-proof', [ChequeController::class, 'settlementProof'])->name('cheques.settlement-proof');
    Route::post('cheques/{cheque}/reopen', [ChequeController::class, 'reopen'])->name('cheques.reopen');
    Route::post('cheques/{cheque}/replace', [ChequeController::class, 'replace'])->name('cheques.replace');
    Route::get('cheques/{cheque}/invoice', [ChequeController::class, 'invoice'])->name('cheques.invoice');
    Route::get('cheques/{cheque}/images/pdf', [ChequeController::class, 'imagesPdf'])->name('cheques.images-pdf');
    Route::get('cheques/{cheque}/images/{side}', [ChequeController::class, 'image'])->whereIn('side', ['front', 'back'])->name('cheques.image');

    // Reports: the company's figures for a period, to read, print or export.
    Route::get('reports/summary', SummaryReportController::class)->name('reports.summary');
    Route::get('reports/payments', [PaymentReportController::class, 'index'])->name('reports.payments');
    Route::get('reports/payments/download', [PaymentReportController::class, 'download'])->name('reports.payments.download');
    Route::get('reports/income', IncomeReportController::class)->name('reports.income');
    Route::get('reports/standard', [StandardReportController::class, 'index'])->name('reports.standard');
    Route::get('reports/standard/download', [StandardReportController::class, 'download'])->name('reports.standard.download');
    Route::get('reports/vat', [VatReportController::class, 'index'])->name('reports.vat');
    Route::get('reports/vat/download', [VatReportController::class, 'download'])->name('reports.vat.download');
    Route::get('reports/receivables', ReceivablesReportController::class)->name('reports.receivables');
    Route::get('reports/contracts', [ContractReportController::class, 'index'])->name('reports.contracts');
    Route::get('reports/contracts/download', [ContractReportController::class, 'download'])->name('reports.contracts.download');
    Route::get('reports/occupancy', [OccupancyReportController::class, 'index'])->name('reports.occupancy');
    Route::get('reports/occupancy/download', [OccupancyReportController::class, 'download'])->name('reports.occupancy.download');
    Route::get('reports/maintenance', MaintenanceReportController::class)->name('reports.maintenance');

    // Maintenance: problems at the properties, tracked to completion with what each one cost.
    Route::resource('maintenance', MaintenanceJobController::class)->except(['destroy'])->parameters(['maintenance' => 'maintenanceJob']);
    Route::post('maintenance/{maintenanceJob}/status', [MaintenanceJobController::class, 'changeStatus'])->name('maintenance.status');
    Route::get('maintenance/{maintenanceJob}/invoice', [MaintenanceJobController::class, 'invoice'])->name('maintenance.invoice');
    Route::get('maintenance/{maintenanceJob}/proof/{side}', [MaintenanceJobController::class, 'proof'])->whereIn('side', ['front', 'back'])->name('maintenance.proof');

    Route::get('configuration/company', [CompanyProfileController::class, 'edit'])->name('configuration.company');
    Route::put('configuration/company', [CompanyProfileController::class, 'update'])->name('configuration.company.update');
    Route::get('configuration/maintenance-statuses', [MaintenanceStatusController::class, 'index'])->name('configuration.maintenance-statuses');
    Route::get('configuration/maintenance-statuses/create', [MaintenanceStatusController::class, 'create'])->name('configuration.maintenance-statuses.create');
    Route::get('configuration/maintenance-statuses/{maintenanceStatus}/edit', [MaintenanceStatusController::class, 'edit'])->name('configuration.maintenance-statuses.edit');
    Route::post('configuration/maintenance-statuses', [MaintenanceStatusController::class, 'store'])->name('configuration.maintenance-statuses.store');
    Route::put('configuration/maintenance-statuses/{maintenanceStatus}', [MaintenanceStatusController::class, 'updateType'])->name('configuration.maintenance-statuses.update');
    Route::delete('configuration/maintenance-statuses/{maintenanceStatus}', [MaintenanceStatusController::class, 'destroyType'])->name('configuration.maintenance-statuses.destroy');
    Route::get('configuration/maintenance-categories', [MaintenanceCategoryController::class, 'index'])->name('configuration.maintenance-categories');
    Route::get('configuration/maintenance-categories/create', [MaintenanceCategoryController::class, 'create'])->name('configuration.maintenance-categories.create');
    Route::get('configuration/maintenance-categories/{maintenanceCategory}/edit', [MaintenanceCategoryController::class, 'edit'])->name('configuration.maintenance-categories.edit');
    Route::post('configuration/maintenance-categories', [MaintenanceCategoryController::class, 'store'])->name('configuration.maintenance-categories.store');
    Route::put('configuration/maintenance-categories/{maintenanceCategory}', [MaintenanceCategoryController::class, 'updateType'])->name('configuration.maintenance-categories.update');
    Route::delete('configuration/maintenance-categories/{maintenanceCategory}', [MaintenanceCategoryController::class, 'destroyType'])->name('configuration.maintenance-categories.destroy');
    Route::get('configuration/cheque-statuses', [ChequeStatusController::class, 'index'])->name('configuration.cheque-statuses');
    Route::get('configuration/cheque-statuses/create', [ChequeStatusController::class, 'create'])->name('configuration.cheque-statuses.create');
    Route::get('configuration/cheque-statuses/{chequeStatus}/edit', [ChequeStatusController::class, 'edit'])->name('configuration.cheque-statuses.edit');
    Route::post('configuration/cheque-statuses', [ChequeStatusController::class, 'store'])->name('configuration.cheque-statuses.store');
    Route::put('configuration/cheque-statuses/{chequeStatus}', [ChequeStatusController::class, 'updateType'])->name('configuration.cheque-statuses.update');
    Route::delete('configuration/cheque-statuses/{chequeStatus}', [ChequeStatusController::class, 'destroyType'])->name('configuration.cheque-statuses.destroy');
    Route::get('configuration/staff-roles', [StaffRoleController::class, 'index'])->name('configuration.staff-roles');
    Route::get('configuration/staff-roles/create', [StaffRoleController::class, 'create'])->name('configuration.staff-roles.create');
    Route::get('configuration/staff-roles/{staffRole}/edit', [StaffRoleController::class, 'edit'])->name('configuration.staff-roles.edit');
    Route::post('configuration/staff-roles', [StaffRoleController::class, 'store'])->name('configuration.staff-roles.store');
    Route::put('configuration/staff-roles/{staffRole}', [StaffRoleController::class, 'updateType'])->name('configuration.staff-roles.update');
    Route::delete('configuration/staff-roles/{staffRole}', [StaffRoleController::class, 'destroyType'])->name('configuration.staff-roles.destroy');
    Route::get('configuration/regional-offices', [RegionalOfficeController::class, 'index'])->name('configuration.regional-offices');
    Route::get('configuration/regional-offices/create', [RegionalOfficeController::class, 'create'])->name('configuration.regional-offices.create');
    Route::get('configuration/regional-offices/{regionalOffice}/edit', [RegionalOfficeController::class, 'edit'])->name('configuration.regional-offices.edit');

    // The company's users: adding them, their roles and what each may do.
    Route::get('configuration/users', [CompanyUserController::class, 'index'])->name('configuration.users');
    Route::get('configuration/users/create', [CompanyUserController::class, 'create'])->name('configuration.users.create');
    Route::post('configuration/users', [CompanyUserController::class, 'store'])->name('configuration.users.store');
    Route::get('configuration/users/{user}', [CompanyUserController::class, 'edit'])->whereNumber('user')->name('configuration.users.edit');
    Route::put('configuration/users/{user}', [CompanyUserController::class, 'update'])->whereNumber('user')->name('configuration.users.update');
    Route::patch('configuration/users/{user}/active', [CompanyUserController::class, 'updateActive'])->whereNumber('user')->name('configuration.users.active');
    Route::patch('configuration/users/{user}/staff', [CompanyUserController::class, 'updateStaff'])->whereNumber('user')->name('configuration.users.staff');

    // Annual maintenance contracts (fire safety, lifts, garbage and the rest):
    // one list per kind of service, named after its sidebar link
    // (amcs.fire-safety, amcs.fire-safety.show, ...). The `service`
    // default tells the controller which kind the page is for.
    foreach (MaintenanceContract::SERVICES as $service) {
        $uri = 'amcs/'.str_replace('_', '-', $service);
        $name = MaintenanceContractController::routeName($service);

        Route::controller(MaintenanceContractController::class)->group(function () use ($service, $uri, $name) {
            Route::get($uri, 'index')->defaults('service', $service)->name($name);
            Route::get("{$uri}/create", 'create')->defaults('service', $service)->name("{$name}.create");
            Route::post($uri, 'store')->defaults('service', $service)->name("{$name}.store");
            Route::get("{$uri}/{maintenanceContract}", 'show')->defaults('service', $service)->whereNumber('maintenanceContract')->name("{$name}.show");
            Route::get("{$uri}/{maintenanceContract}/edit", 'edit')->defaults('service', $service)->whereNumber('maintenanceContract')->name("{$name}.edit");
            Route::put("{$uri}/{maintenanceContract}", 'update')->defaults('service', $service)->whereNumber('maintenanceContract')->name("{$name}.update");
            Route::get("{$uri}/{maintenanceContract}/document", 'document')->defaults('service', $service)->whereNumber('maintenanceContract')->name("{$name}.document");
        });
    }

    // The contractors' visit schedules and the cheques paying them, for every kind of contract.
    Route::controller(MaintenanceVisitController::class)->group(function () {
        Route::get('amcs/visits', 'index')->name('amc-visits.index');
        Route::get('amcs/contracts/{maintenanceContract}', 'contract')->name('amcs.contract');
        Route::post('amcs/contracts/{maintenanceContract}/visits', 'store')->name('amc-visits.store');
        Route::put('amcs/visits/{maintenanceVisit}', 'reschedule')->name('amc-visits.reschedule');
        Route::post('amcs/visits/{maintenanceVisit}/status', 'changeStatus')->name('amc-visits.status');
        Route::delete('amcs/visits/{maintenanceVisit}', 'destroy')->name('amc-visits.destroy');
        Route::get('amcs/visits/{maintenanceVisit}/report', 'report')->name('amc-visits.report');
    });
    Route::post('amcs/contracts/{maintenanceContract}/cheques', [ChequeController::class, 'scheduleMaintenanceContract'])->name('amcs.cheques.store');

    // Quotations: the types a company makes, each with its HTML template, the quotations
    // written from them in the editor, and everything sent, kept as it went out.
    Route::controller(QuotationTypeController::class)->group(function () {
        Route::get('quotations/types', 'index')->name('quotation-types.index');
        Route::get('quotations/types/create', 'create')->name('quotation-types.create');
        Route::post('quotations/types', 'store')->name('quotation-types.store');
        Route::get('quotations/types/{quotationType}/edit', 'edit')->whereNumber('quotationType')->name('quotation-types.edit');
        Route::put('quotations/types/{quotationType}', 'update')->whereNumber('quotationType')->name('quotation-types.update');
        Route::delete('quotations/types/{quotationType}', 'destroy')->whereNumber('quotationType')->name('quotation-types.destroy');
    });
    Route::controller(QuotationWhatsappController::class)->group(function () {
        Route::get('quotations/whatsapp', 'edit')->name('quotation-whatsapp.edit');
        Route::put('quotations/whatsapp', 'update')->middleware('throttle:20,1')->name('quotation-whatsapp.update');
        Route::delete('quotations/whatsapp', 'destroy')->name('quotation-whatsapp.destroy');
    });
    Route::controller(QuotationController::class)->group(function () {
        Route::get('quotations', 'index')->name('quotations.index');
        Route::get('quotations/history', 'history')->name('quotations.history');
        Route::get('quotations/create', 'create')->name('quotations.create');
        Route::post('quotations', 'store')->name('quotations.store');
        Route::post('quotations/images', 'storeImage')->middleware('throttle:60,1')->name('quotations.images.store');
        Route::get('quotations/images/{name}', 'image')->where('name', '[A-Za-z0-9]+\.[a-z]{3,4}')->name('quotations.images.show');
        Route::get('quotations/{quotation}', 'show')->whereNumber('quotation')->name('quotations.show');
        Route::get('quotations/{quotation}/edit', 'edit')->whereNumber('quotation')->name('quotations.edit');
        Route::put('quotations/{quotation}', 'update')->whereNumber('quotation')->name('quotations.update');
        Route::post('quotations/{quotation}/duplicate', 'duplicate')->whereNumber('quotation')->name('quotations.duplicate');
        Route::delete('quotations/{quotation}', 'destroy')->whereNumber('quotation')->name('quotations.destroy');
    });
    Route::post('quotations/{quotation}/send', [QuotationSendController::class, 'store'])->whereNumber('quotation')->middleware('throttle:30,1')->name('quotations.send');
    Route::get('quotations/sends/{quotationSend}/pdf', [QuotationSendController::class, 'pdf'])->whereNumber('quotationSend')->name('quotations.sends.pdf');

    // Scout, the AI assistant: its page, asking it, the user's own chats, and the keys other AI apps use (see routes/ai.php).
    Route::controller(AssistantController::class)->group(function () {
        Route::get('assistant', 'index')->name('assistant');
        Route::post('assistant/ask', 'ask')->name('assistant.ask');
        Route::get('assistant/chats/{chat}', 'show')->whereUuid('chat')->name('assistant.chats.show');
        Route::patch('assistant/chats/{chat}', 'update')->whereUuid('chat')->name('assistant.chats.update');
        Route::delete('assistant/chats/{chat}', 'destroy')->whereUuid('chat')->name('assistant.chats.destroy');
        Route::put('assistant/chats/{chat}/messages/{message}/rating', 'rate')->whereUuid(['chat', 'message'])->name('assistant.chats.rate');
    });
    Route::controller(AssistantKeyController::class)->group(function () {
        Route::post('assistant/keys', 'store')->middleware('throttle:10,1')->name('assistant.keys.store');
        Route::delete('assistant/keys/{key}', 'destroy')->whereNumber('key')->name('assistant.keys.destroy');
    });

    // The team chat: the company's room ("room") and messages with a colleague (their id).
    Route::controller(ChatController::class)->middleware('can:use-chat')->group(function () {
        Route::get('chat', 'index')->name('chat.index');
        Route::get('chat/{thread}/messages', 'messages')->where('thread', 'room|[0-9]{1,18}')->name('chat.messages');
        Route::post('chat/{thread}/messages', 'store')->where('thread', 'room|[0-9]{1,18}')->middleware('throttle:60,1,chat-send')->name('chat.store');
        Route::post('chat/{thread}/read', 'read')->where('thread', 'room|[0-9]{1,18}')->name('chat.read');
        Route::post('chat/{thread}/typing', 'typing')->where('thread', 'room|[0-9]{1,18}')->middleware('throttle:60,1,chat-typing')->name('chat.typing');
    });

    // Help and support: a guide and a video for each page, and tickets to the EstateCamp team.
    Route::controller(HelpController::class)->group(function () {
        Route::get('help', 'index')->name('help');
        Route::get('help/guides/{helpGuide}', 'show')->name('help.show');
        Route::get('help/files/{name}', 'file')->where('name', '[a-z0-9.-]+')->name('help.file');
    });
    Route::controller(SupportTicketController::class)->group(function () {
        Route::get('help/tickets/create', 'create')->name('support.create');
        Route::post('help/tickets', 'store')->middleware('throttle:10,1')->name('support.store');
        Route::get('help/tickets/{supportTicket}', 'show')->whereNumber('supportTicket')->name('support.show');
        Route::post('help/tickets/{supportTicket}/messages', 'reply')->middleware('throttle:20,1')->whereNumber('supportTicket')->name('support.reply');
        Route::post('help/tickets/{supportTicket}/resolve', 'resolve')->whereNumber('supportTicket')->name('support.resolve');
        Route::get('help/attachments/{supportAttachment}', 'attachment')->whereNumber('supportAttachment')->name('support.attachment');
    });
});

Route::middleware(['auth', 'verified', 'can:view-admin-dashboard'])->group(function () {
    Route::get('/admin', AdminDashboardController::class)->name('admin.dashboard');

    // Which pages each company may use, whatever its users' own permissions say.
    Route::get('/admin/companies', [AdminCompanyController::class, 'index'])->name('admin.companies.index');
    Route::get('/admin/companies/{company}', [AdminCompanyController::class, 'edit'])->whereNumber('company')->name('admin.companies.edit');
    Route::put('/admin/companies/{company}', [AdminCompanyController::class, 'update'])->whereNumber('company')->name('admin.companies.update');

    // Putting a month a company downloaded back into it: the zip is sent in parts, checked, then imported.
    Route::controller(AdminMonthImportController::class)->prefix('/admin/companies/{company}/import')->whereNumber('company')->name('admin.companies.import.')->group(function () {
        Route::get('/', 'create')->name('create');
        Route::post('/parts', 'storePart')->name('parts');
        Route::post('/check', 'check')->name('check');
        Route::post('/', 'store')->name('store');
    });

    // The parent super admin working inside any company, and back in their own.
    Route::post('/admin/companies/{company}/open', [AdminCompanyController::class, 'open'])->whereNumber('company')->name('admin.companies.open');
    Route::delete('/admin/companies/open', [AdminCompanyController::class, 'leave'])->name('admin.companies.leave');

    // Which AI ECScout runs on, and how many questions each company may ask.
    Route::get('/admin/assistant', [AdminAssistantSettingsController::class, 'edit'])->name('admin.assistant.edit');
    Route::put('/admin/assistant', [AdminAssistantSettingsController::class, 'update'])->middleware('throttle:20,1')->name('admin.assistant.update');

    // Demo requests sent from the EstateCamp website, followed up by the team.
    Route::get('/admin/demo-requests', [AdminDemoRequestController::class, 'index'])->name('admin.demo-requests.index');
    Route::patch('/admin/demo-requests/{demoRequest}', [AdminDemoRequestController::class, 'update'])->whereNumber('demoRequest')->name('admin.demo-requests.update');

    // Support tickets from every company, answered by the team.
    Route::get('/admin/support-tickets', [AdminSupportTicketController::class, 'index'])->name('admin.support-tickets.index');
    Route::get('/admin/support-tickets/{supportTicket}', [AdminSupportTicketController::class, 'show'])->whereNumber('supportTicket')->name('admin.support-tickets.show');
    Route::post('/admin/support-tickets/{supportTicket}/messages', [AdminSupportTicketController::class, 'reply'])->whereNumber('supportTicket')->name('admin.support-tickets.reply');
    Route::patch('/admin/support-tickets/{supportTicket}', [AdminSupportTicketController::class, 'update'])->whereNumber('supportTicket')->name('admin.support-tickets.update');
});

Route::middleware('auth')->group(function () {
    Route::get('/profile', [ProfileController::class, 'edit'])->name('profile.edit');
    Route::patch('/profile', [ProfileController::class, 'update'])->name('profile.update');
    Route::delete('/profile', [ProfileController::class, 'destroy'])->name('profile.destroy');
    Route::delete('/profile/sessions', [ProfileController::class, 'destroyOtherSessions'])->name('profile.sessions.destroy');
});

require __DIR__.'/auth.php';
