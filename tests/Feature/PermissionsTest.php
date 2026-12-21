<?php

use App\Http\Middleware\AuthorizeByPermission;
use App\Mail\AccountCredentials;
use App\Models\Company;
use App\Models\Property;
use App\Models\StaffMember;
use App\Models\User;
use App\Models\UserRole;
use Illuminate\Routing\Route as RouteDefinition;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->company = Company::factory()->create();
    $this->superAdmin = companyUser(UserRole::SUPER_ADMIN);
});

/**
 * A user of the test company with `$role` (a UserRole slug, or null for none).
 */
function companyUser(?string $role, array $attributes = []): User
{
    return User::factory()->create([
        'company_id' => test()->company->id,
        'user_role_id' => $role ? UserRole::builtIn($role)->id : null,
        ...$attributes,
    ]);
}

/**
 * An office admin who may manage users but not the payroll, as a company
 * might set one up.
 */
function officeAdminWithoutPayroll(): User
{
    return companyUser(UserRole::OFFICE_ADMIN, ['permissions' => User::expandPermissions(['*', '!payroll.*'])]);
}

test('names a permission for every signed-in page, or leaves it open on purpose', function () {
    $uncovered = collect(Route::getRoutes()->getRoutes())
        ->filter(fn (RouteDefinition $route) => in_array('permission', $route->gatherMiddleware(), true))
        ->map(fn (RouteDefinition $route) => $route->getName() ?? $route->uri())
        ->reject(fn (string $name) => AuthorizeByPermission::forRoute($name) !== [] || Str::is(config('permissions.open_routes'), $name))
        ->values()
        ->all();

    $missing = collect(config('permissions.modules'))->flatten()->unique()->reject(fn (string $name) => Route::has($name))->values()->all();

    expect($uncovered)->toBe([])->and($missing)->toBe([]);
});

test('lets each role open what it allows', function () {
    $officeAdmin = companyUser(UserRole::OFFICE_ADMIN);
    $areaManager = companyUser(UserRole::AREA_MANAGER);
    $campBoss = companyUser(UserRole::CAMP_BOSS);

    $this->actingAs($officeAdmin)->get(route('payroll.index'))->assertOk();
    $this->actingAs($officeAdmin)->get(route('configuration.users'))->assertOk();

    $this->actingAs($areaManager)->get(route('rooms.create'))->assertForbidden();
    $this->actingAs($areaManager)->get(route('payroll.index'))->assertForbidden();
    $this->actingAs($areaManager)->get(route('reports.summary'))->assertForbidden();

    $this->actingAs($campBoss)->get(route('invoices.index'))->assertForbidden();
    $this->actingAs($campBoss)->get(route('payments.create'))->assertOk();
    $this->actingAs($campBoss)->get(route('rooms.create'))->assertForbidden();
    $this->actingAs($campBoss)->get(route('configuration.users'))->assertForbidden();

    $this->actingAs($campBoss)
        ->get(route('properties.index'))
        ->assertInertia(fn (Assert $page) => $page
            ->where('auth.permissions', fn ($permissions) => collect($permissions)->contains('rent_collections.create') && ! collect($permissions)->contains('payroll.view')));
});

test('gives an area manager and a camp boss the same short list, on the staff or not', function (string $role) {
    $user = companyUser($role);
    $expected = [
        'assistant.view',
        'properties.view', 'rooms.view', 'rooms.edit', 'shops.view', 'shops.edit', 'apartments.view', 'apartments.edit',
        'clients.view', 'clients.create', 'clients.edit', 'contracts.view', 'individuals.view',
        'rentals.view', 'rentals.create', 'rentals.edit', 'rentals.end',
        'occupants.view', 'occupants.create', 'occupants.edit', 'occupants.remove',
        'amc_visits.view', 'amc_visits.manage',
        'payments_received.view', 'payments_received.create', 'payments_received.status',
        'rent_collections.view', 'rent_collections.create', 'rent_collections.void',
        'maintenance_bills.view', 'maintenance_bills.pay', 'utility_bills.view', 'utility_bills.pay', 'property_payments.view',
        'out_utilities.view', 'out_utilities.edit', 'out_bank.view', 'out_bank.edit', 'out_cash.view', 'out_cash.edit', 'out_expenses.view', 'out_expenses.edit',
        'other_payments.view', 'other_payments.create', 'other_payments.edit', 'property_income.view', 'property_income.create', 'property_income.edit',
        'report_occupancy.view', 'report_maintenance.view',
    ];

    expect($user->permissionKeys())->toEqualCanonicalizing($expected);

    // Their staff record's access level opens payroll and salaries to others, but not to a camp role.
    StaffMember::factory()->create(['company_id' => $this->company->id, 'user_id' => $user->id, 'access' => 'supervisor']);
    expect($user->fresh()->permissionKeys())->toEqualCanonicalizing($expected);

    $this->actingAs($user->fresh())->get(route('assistant'))->assertOk();
    $this->actingAs($user->fresh())->getJson(route('chat.index'))->assertOk();
})->with([UserRole::AREA_MANAGER, UserRole::CAMP_BOSS]);

test('takes the pages a company has switched off away from all its users', function () {
    $this->company->forceFill(['disabled_features' => ['rooms', 'payroll']])->save();

    $this->actingAs($this->superAdmin)->get(route('rooms.create'))->assertForbidden();
    $this->actingAs($this->superAdmin)->get(route('payroll.index'))->assertForbidden();
    $this->actingAs($this->superAdmin)->get(route('properties.index'))->assertOk();

    $this->actingAs($this->superAdmin)
        ->get(route('dashboard'))
        ->assertInertia(fn (Assert $page) => $page
            ->where('auth.permissions', fn ($permissions) => ! collect($permissions)->contains(fn (string $permission) => Str::startsWith($permission, ['rooms.', 'payroll.']))));
});

test('lets only a platform admin switch a company’s pages, and keeps the ones it needs', function () {
    $platformAdmin = User::factory()->admin()->create();

    $this->actingAs($this->superAdmin)->get(route('admin.companies.index'))->assertForbidden();
    $this->actingAs($this->superAdmin)->put(route('admin.companies.update', $this->company), ['disabled_features' => ['rooms']])->assertForbidden();

    $this->actingAs($platformAdmin)->get(route('admin.companies.edit', $this->company))->assertOk();
    $this->actingAs($platformAdmin)->put(route('admin.companies.update', $this->company), ['disabled_features' => ['users']])->assertSessionHasErrors('disabled_features.0');

    $this->actingAs($platformAdmin)->put(route('admin.companies.update', $this->company), ['disabled_features' => ['rooms', 'payroll']])->assertSessionHasNoErrors();
    expect($this->company->fresh()->disabled_features)->toBe(['rooms', 'payroll']);

    $this->actingAs($platformAdmin)->put(route('admin.companies.update', $this->company), ['disabled_features' => []])->assertSessionHasNoErrors();
    expect($this->company->fresh()->disabled_features)->toBeNull();
});

test('lets a platform admin set a company to count its extra payments as revenue', function () {
    $platformAdmin = User::factory()->admin()->create();

    $this->actingAs($this->superAdmin)->put(route('admin.companies.update', $this->company), ['disabled_features' => [], 'extra_payments_in_revenue' => true])->assertForbidden();
    expect($this->company->fresh()->countsExtraPaymentsAsRevenue())->toBeFalse();

    $this->actingAs($platformAdmin)->put(route('admin.companies.update', $this->company), ['disabled_features' => [], 'extra_payments_in_revenue' => true])->assertSessionHasNoErrors();
    expect($this->company->fresh()->countsExtraPaymentsAsRevenue())->toBeTrue();

    $this->actingAs($platformAdmin)->put(route('admin.companies.update', $this->company), ['disabled_features' => []])->assertSessionHasNoErrors();
    expect($this->company->fresh()->countsExtraPaymentsAsRevenue())->toBeTrue();
});

test('adds a user with the password chosen for them, which they sign in with', function () {
    Mail::fake();
    $layla = ['first_name' => 'Layla', 'last_name' => 'Haddad', 'email' => 'layla@example.test', 'role' => UserRole::OFFICE_ADMIN];

    $this->actingAs($this->superAdmin)->post(route('configuration.users.store'), $layla)->assertSessionHasErrors('password');
    $this->actingAs($this->superAdmin)->post(route('configuration.users.store'), [...$layla, 'password' => 'short'])->assertSessionHasErrors('password');

    $this->actingAs($this->superAdmin)
        ->post(route('configuration.users.store'), [...$layla, 'password' => 'Layla-Passw0rd'])
        ->assertSessionHasNoErrors();

    $user = User::where('email', 'layla@example.test')->sole();

    expect($user->company_id)->toBe($this->company->id)
        ->and($user->name)->toBe('Layla Haddad')
        ->and($user->role->slug)->toBe(UserRole::OFFICE_ADMIN)
        ->and($user->is_admin)->toBeFalse()
        ->and($user->permissions)->toBeNull();

    Mail::assertQueued(AccountCredentials::class, fn (AccountCredentials $mail) => $mail->user->is($user) && $mail->password === 'Layla-Passw0rd');

    $this->actingAs($this->superAdmin)
        ->post(route('configuration.users.store'), [...$layla, 'first_name' => 'Again', 'password' => 'Layla-Passw0rd'])
        ->assertSessionHasErrors('email');

    Auth::forgetGuards();
    $this->post('/login', ['email' => 'layla@example.test', 'password' => 'Layla-Passw0rd']);
    $this->assertAuthenticatedAs($user);
});

test('adds every user but a super admin to the staff, active and signed in as themselves', function () {
    Mail::fake();
    $camp = Property::factory()->create(['company_id' => $this->company->id]);

    $this->actingAs($this->superAdmin)
        ->post(route('configuration.users.store'), ['first_name' => 'Omar', 'last_name' => 'Saeed', 'email' => 'omar@example.test', 'role' => UserRole::CAMP_BOSS, 'property_ids' => [$camp->id], 'password' => 'Omar-Passw0rd'])
        ->assertSessionHasNoErrors();
    $this->actingAs($this->superAdmin)
        ->post(route('configuration.users.store'), ['first_name' => 'Nadia', 'last_name' => 'Aziz', 'email' => 'nadia@example.test', 'role' => UserRole::SUPER_ADMIN, 'password' => 'Nadia-Passw0rd'])
        ->assertSessionHasNoErrors();

    $campBoss = User::where('email', 'omar@example.test')->sole();
    $member = $campBoss->staffMember;

    expect($campBoss->is_active)->toBeTrue()
        ->and($member->only(['company_id', 'full_name', 'email', 'status', 'work_level', 'property_id', 'access', 'app_access', 'gender']))->toBe([
            'company_id' => $this->company->id,
            'full_name' => 'Omar Saeed',
            'email' => 'omar@example.test',
            'status' => 'active',
            'work_level' => 'site',
            'property_id' => $camp->id,
            'access' => 'supervisor',
            'app_access' => true,
            'gender' => null,
        ])
        ->and($member->role->slug)->toBe('property_boss')
        ->and($member->employee_number)->toStartWith('EMP-')
        ->and(User::where('email', 'nadia@example.test')->sole()->staffMember)->toBeNull();
});

test('refuses to sign in a user whose account is switched off', function () {
    $user = companyUser(UserRole::OFFICE_ADMIN, ['password' => 'Office-Passw0rd', 'is_active' => false]);

    $this->post('/login', ['email' => $user->email, 'password' => 'Office-Passw0rd'])->assertSessionHasErrors('email');
    $this->assertGuest();

    $this->actingAs($user)->get(route('dashboard'))->assertRedirect(route('login'));
    $this->assertGuest();
});

test('opens the add user page with the roles the editor may give', function () {
    $this->actingAs(officeAdminWithoutPayroll())
        ->get(route('configuration.users.create'))
        ->assertInertia(fn (Assert $page) => $page
            ->component('Configuration/AddUser')
            ->has('roles', count(UserRole::BUILT_IN))
            ->where('roles', fn ($roles) => collect($roles)->pluck('givable', 'value')->only([UserRole::SUPER_ADMIN, UserRole::OFFICE_ADMIN, UserRole::AREA_MANAGER])->all() === [
                UserRole::SUPER_ADMIN => false,
                UserRole::OFFICE_ADMIN => false,
                UserRole::AREA_MANAGER => true,
            ])
            ->has('properties'));

    $this->actingAs(companyUser(UserRole::CAMP_BOSS))->get(route('configuration.users.create'))->assertForbidden();
});

test('adds a user with the permissions ticked for them, within what the editor may give', function () {
    Mail::fake();

    $this->actingAs(officeAdminWithoutPayroll())
        ->post(route('configuration.users.store'), [
            'first_name' => 'Sara',
            'last_name' => 'Khan',
            'email' => 'sara@example.test',
            'role' => UserRole::AREA_MANAGER,
            'property_ids' => [Property::factory()->create(['company_id' => $this->company->id])->id],
            'password' => 'Sara-Passw0rd',
            // Asking to add them switched off is ignored: every new user starts active.
            'is_active' => false,
            // The editor has no payroll access, so it is not given.
            'permissions' => ['rooms.view', 'rooms.create', 'payroll.manage'],
        ])
        ->assertSessionHasNoErrors();

    $user = User::where('email', 'sara@example.test')->sole();

    expect($user->is_active)->toBeTrue()
        ->and($user->staffMember)->not->toBeNull()
        ->and($user->permissions)->toBe(['rooms.view', 'rooms.create']);
});

test('keeps a new user on their role when the ticks are what the role gives', function () {
    Mail::fake();
    $roles = collect($this->actingAs($this->superAdmin)->get(route('configuration.users.create'))->viewData('page')['props']['roles'])->keyBy('value');
    $officeAdmin = $roles[UserRole::OFFICE_ADMIN];

    $this->actingAs($this->superAdmin)
        ->post(route('configuration.users.store'), [
            'first_name' => 'Layla',
            'last_name' => 'Haddad',
            'email' => 'layla@example.test',
            'role' => UserRole::OFFICE_ADMIN,
            'password' => 'Layla-Passw0rd',
            'permissions' => array_values(array_unique([...$officeAdmin['permissions'], ...$officeAdmin['staffPages']])),
        ])
        ->assertSessionHasNoErrors();

    $user = User::where('email', 'layla@example.test')->sole();

    expect($user->permissions)->toBeNull()
        ->and($user->staffMember)->not->toBeNull();
});

test('gives a camp boss more than one property, and an office admin none', function () {
    Mail::fake();
    [$first, $second] = Property::factory()->count(2)->create(['company_id' => $this->company->id]);
    $add = fn (string $email, string $role) => $this->actingAs($this->superAdmin)
        ->post(route('configuration.users.store'), ['first_name' => 'Omar', 'last_name' => 'Saeed', 'email' => $email, 'role' => $role, 'property_ids' => [$first->id, $second->id], 'password' => 'Omar-Passw0rd']);

    $add('omar@example.test', UserRole::CAMP_BOSS)->assertSessionHasNoErrors();
    $add('office@example.test', UserRole::OFFICE_ADMIN)->assertSessionHasNoErrors();

    $campBoss = User::where('email', 'omar@example.test')->sole();

    expect($campBoss->campPropertyIds())->toEqualCanonicalizing([$first->id, $second->id])
        ->and($campBoss->staffMember->property_id)->toBe($first->id)
        ->and(User::where('email', 'office@example.test')->sole()->campPropertyIds())->toBeNull();
});

test('switches a user off and back on from their permissions page', function () {
    $colleague = companyUser(UserRole::OFFICE_ADMIN);
    $save = fn (array $input) => $this->actingAs($this->superAdmin)->put(route('configuration.users.update', $colleague), ['role' => UserRole::OFFICE_ADMIN, 'custom' => false, ...$input]);

    $save(['is_active' => false])->assertSessionHasNoErrors();
    expect($colleague->fresh()->is_active)->toBeFalse();

    $this->actingAs($this->superAdmin)
        ->get(route('configuration.users'))
        ->assertInertia(fn (Assert $page) => $page->where('users', fn ($users) => $users->firstWhere('id', $colleague->id)['isActive'] === false));

    // Saved without the box, they stay as they were.
    $save([])->assertSessionHasNoErrors();
    expect($colleague->fresh()->is_active)->toBeFalse();

    $save(['is_active' => true])->assertSessionHasNoErrors();
    expect($colleague->fresh()->is_active)->toBeTrue();
});

test('switches a user off from the users list and back on, but never the editor themselves', function () {
    $colleague = companyUser(UserRole::AREA_MANAGER);
    $switch = fn (User $editor, User $user, bool $isActive) => $this->actingAs($editor)->patch(route('configuration.users.active', $user), ['is_active' => $isActive]);

    $switch($this->superAdmin, $colleague, false)->assertRedirect()->assertSessionHasNoErrors();
    expect($colleague->fresh()->is_active)->toBeFalse();

    // Signed out on their next request.
    $this->actingAs($colleague->fresh())->get(route('dashboard'))->assertRedirect(route('login'));
    $this->assertGuest();

    $switch($this->superAdmin, $colleague, true)->assertSessionHasNoErrors();
    expect($colleague->fresh()->is_active)->toBeTrue();

    $switch($this->superAdmin, $this->superAdmin, false)->assertForbidden();
    $switch(companyUser(UserRole::CAMP_BOSS), $colleague, false)->assertForbidden();
    expect($this->superAdmin->fresh()->is_active)->toBeTrue()
        ->and($colleague->fresh()->is_active)->toBeTrue();
});

test('takes a user off the staff and back on with the same record, while they keep signing in', function () {
    $this->actingAs($this->superAdmin)->post(route('configuration.users.store'), [
        'first_name' => 'Omar',
        'last_name' => 'Saleh',
        'email' => 'omar@example.test',
        'password' => 'Omar-Passw0rd',
        'role' => UserRole::OFFICE_ADMIN,
    ])->assertSessionHasNoErrors();
    $omar = User::where('email', 'omar@example.test')->sole();
    $recordId = $omar->staffMember->id;
    $setStaff = fn (User $user, bool $isStaff) => $this->actingAs($this->superAdmin)->patch(route('configuration.users.staff', $user), ['is_staff' => $isStaff]);

    $setStaff($omar, false)->assertSessionHasNoErrors();

    expect($omar->fresh()->staffMember)->toBeNull()
        ->and(StaffMember::withTrashed()->find($recordId)->trashed())->toBeTrue();

    // Off the staff, they still sign in with their role.
    $this->actingAs($omar->fresh())->get(route('configuration.users'))->assertOk();

    $setStaff($omar, true)->assertSessionHasNoErrors();

    expect($omar->fresh()->staffMember->id)->toBe($recordId)
        ->and($omar->fresh()->staffMember->trashed())->toBeFalse();

    $setStaff(companyUser(UserRole::SUPER_ADMIN), true)->assertSessionHasErrors('is_staff');

    $staffSignIn = companyUser(null);
    StaffMember::factory()->create(['company_id' => $this->company->id, 'user_id' => $staffSignIn->id, 'access' => 'self']);
    $setStaff($staffSignIn, false)->assertSessionHasErrors('is_staff');
    expect($staffSignIn->fresh()->staffMember)->not->toBeNull();
});

test('renames a user and changes their email from their page, on their staff record too', function () {
    $this->actingAs($this->superAdmin)->post(route('configuration.users.store'), [
        'first_name' => 'Layla',
        'last_name' => 'Haddad',
        'email' => 'layla@example.test',
        'password' => 'Layla-Passw0rd',
        'role' => UserRole::OFFICE_ADMIN,
    ])->assertSessionHasNoErrors();
    $layla = User::where('email', 'layla@example.test')->sole();

    $this->actingAs($this->superAdmin)
        ->get(route('configuration.users.edit', $layla))
        ->assertInertia(fn (Assert $page) => $page->where('user.firstName', 'Layla')->where('user.lastName', 'Haddad'));

    $save = fn (array $input) => $this->actingAs($this->superAdmin)->put(route('configuration.users.update', $layla), ['role' => UserRole::OFFICE_ADMIN, 'custom' => false, ...$input]);

    $save(['first_name' => 'Layla', 'last_name' => 'Al Haddad', 'email' => 'layla.h@example.test'])->assertSessionHasNoErrors();
    $layla->refresh();

    expect($layla->name)->toBe('Layla Al Haddad')
        ->and($layla->email)->toBe('layla.h@example.test')
        ->and($layla->staffMember->full_name)->toBe('Layla Al Haddad')
        ->and($layla->staffMember->email)->toBe('layla.h@example.test');

    $save(['first_name' => 'Layla', 'last_name' => 'Haddad', 'email' => $this->superAdmin->email])->assertSessionHasErrors('email');
});

test('saves a new password with a user’s access, which they then sign in with', function () {
    $colleague = companyUser(UserRole::OFFICE_ADMIN, ['remember_token' => 'remembered']);
    $oldPassword = $colleague->password;
    $save = fn (array $input) => $this->actingAs($this->superAdmin)->put(route('configuration.users.update', $colleague), ['role' => UserRole::OFFICE_ADMIN, 'custom' => false, ...$input]);

    $save(['password' => 'short'])->assertSessionHasErrors('password');

    // Left empty, their password stays as it was.
    $save(['password' => ''])->assertSessionHasNoErrors();
    expect($colleague->fresh()->password)->toBe($oldPassword);

    $save(['password' => 'Office-Admin-2026'])->assertSessionHasNoErrors();

    // A sign-in they asked to be remembered ends with the old password.
    expect($colleague->fresh()->remember_token)->not->toBe('remembered');

    Auth::forgetGuards();
    $this->post('/login', ['email' => $colleague->email, 'password' => 'Office-Admin-2026']);
    $this->assertAuthenticatedAs($colleague);
});

test('narrows a user to the permissions chosen for them, and puts them back on their role', function () {
    $manager = companyUser(UserRole::OFFICE_ADMIN);

    $this->actingAs($this->superAdmin)
        ->put(route('configuration.users.update', $manager), ['role' => UserRole::OFFICE_ADMIN, 'custom' => true, 'permissions' => ['rooms.view', 'rooms.create']])
        ->assertSessionHasNoErrors();

    expect($manager->fresh()->permissions)->toBe(['rooms.view', 'rooms.create']);

    $this->actingAs($manager->fresh())->get(route('rooms.create'))->assertOk();
    $this->actingAs($manager->fresh())->get(route('properties.index'))->assertForbidden();
    // Without the dashboard, the app opens on the first page they may see.
    $this->actingAs($manager->fresh())->get(route('dashboard'))->assertRedirect(route('rooms.index'));

    $this->actingAs($this->superAdmin)
        ->put(route('configuration.users.update', $manager), ['role' => UserRole::OFFICE_ADMIN, 'custom' => false, 'permissions' => []])
        ->assertSessionHasNoErrors();

    expect($manager->fresh()->permissions)->toBeNull();
    $this->actingAs($manager->fresh())->get(route('properties.index'))->assertOk();
});

test('keeps anyone from giving access they do not have themselves', function () {
    $editor = officeAdminWithoutPayroll();
    $colleague = companyUser(UserRole::OFFICE_ADMIN, ['permissions' => ['rooms.view', 'payroll.view']]);
    $campBoss = companyUser(UserRole::CAMP_BOSS);

    // No one changes their own access, or a super admin's unless they are one.
    $this->actingAs($editor)->put(route('configuration.users.update', $editor), ['role' => UserRole::OFFICE_ADMIN])->assertForbidden();
    $this->actingAs($editor)->put(route('configuration.users.update', $this->superAdmin), ['role' => UserRole::OFFICE_ADMIN])->assertForbidden();

    // Only a super admin makes another, and a role may not bring more than the editor has.
    $this->actingAs($editor)->put(route('configuration.users.update', $colleague), ['role' => UserRole::SUPER_ADMIN])->assertSessionHasErrors('role');
    $this->actingAs($editor)->put(route('configuration.users.update', $campBoss), ['role' => UserRole::OFFICE_ADMIN])->assertSessionHasErrors('role');
    $this->actingAs($editor)->post(route('configuration.users.store'), ['first_name' => 'Ahmed', 'last_name' => 'Ali', 'email' => 'ahmed@example.test', 'role' => UserRole::OFFICE_ADMIN])->assertSessionHasErrors('role');

    // What the editor lacks is neither given nor taken away.
    $this->actingAs($editor)
        ->put(route('configuration.users.update', $colleague), ['role' => UserRole::OFFICE_ADMIN, 'custom' => true, 'permissions' => ['shops.view', 'payroll.manage']])
        ->assertSessionHasNoErrors();

    expect($colleague->fresh()->permissions)->toBe(['shops.view', 'payroll.view']);

    // Another company's users are not found.
    $outsider = User::factory()->create(['company_id' => Company::factory()->create()->id, 'user_role_id' => UserRole::builtIn(UserRole::OFFICE_ADMIN)->id]);
    $this->actingAs($editor)->get(route('configuration.users.edit', $outsider))->assertNotFound();
});

test('shows a user’s permissions page by page, with what the editor may give', function () {
    $manager = companyUser(UserRole::AREA_MANAGER);

    $this->actingAs($this->superAdmin)
        ->get(route('configuration.users.edit', $manager))
        ->assertInertia(fn (Assert $page) => $page
            ->component('Configuration/UserPermissions')
            ->where('user.kind', 'role')
            ->where('user.custom', false)
            ->where('user.canEdit', true)
            ->where('user.permissions', User::expandPermissions(config('permissions.roles.area_manager')))
            ->where('companyWide', config('permissions.company_wide'))
            ->has('modules', count(config('permissions.modules'))));

    $this->actingAs($this->superAdmin)
        ->get(route('configuration.users'))
        ->assertInertia(fn (Assert $page) => $page
            ->component('Configuration/Users')
            ->has('users', 2)
            ->where('users', fn ($users) => $users->firstWhere('isYou', true)['canEdit'] === false && $users->firstWhere('isYou', false)['canEdit'] === true));
});

test('puts a staff sign-in back on its access level when that changes', function () {
    $member = StaffMember::factory()->create(['company_id' => $this->company->id, 'email' => 'cook@example.test']);
    $member->syncSignIn(true, 'supervisor', false, 'password');
    $user = $member->user;

    $this->actingAs($this->superAdmin)
        ->put(route('configuration.users.update', $user), ['custom' => true, 'permissions' => ['staff.view']])
        ->assertSessionHasNoErrors();

    expect($user->fresh()->permissions)->toBe(['staff.view']);

    $member->fresh()->syncSignIn(true, 'admin', false);

    expect($user->fresh()->permissions)->toBeNull()
        ->and($user->fresh()->permissionKeys())->toContain('payroll.manage');
});
