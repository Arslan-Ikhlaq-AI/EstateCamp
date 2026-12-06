<?php

use App\Models\Company;
use App\Models\MaintenanceCategory;
use App\Models\MaintenanceJob;
use App\Models\User;
use App\Models\UserRole;
use Database\Seeders\PortfolioSeeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->seed(PortfolioSeeder::class);

    $this->admin = User::where('email', 'omar.rahman@horizonfm.test')->sole();
    $this->member = User::factory()->create(['company_id' => $this->admin->company_id, 'is_admin' => false]);
    $this->company = Company::findOrFail($this->admin->company_id);
});

/**
 * @return array<string, mixed>
 */
function companyProfileInput(array $overrides = []): array
{
    return [
        'name' => 'Horizon Facilities Management',
        'legal_name' => 'Horizon Facilities Management L.L.C.',
        'short_name' => 'Horizon FM',
        'tax_registration_number' => '100234567800003',
        'email' => 'hello@horizonfm.test',
        'website' => 'https://horizonfm.test',
        'city' => 'Dubai',
        'country_code' => 'ae',
        'default_currency' => 'aed',
        'timezone' => 'Asia/Dubai',
        ...$overrides,
    ];
}

test('shows the company profile with its figures', function () {
    $this->actingAs($this->member)
        ->get(route('configuration.company'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Configuration/Company')
            ->where('company.name', $this->company->name)
            ->where('figures.properties', $this->company->properties()->count())
            ->has('currencies')
            ->has('timezones')
        );
});

test('saves the company profile and its logo, leaving the status alone', function () {
    Storage::fake('public');

    $this->actingAs($this->member)
        ->put(route('configuration.company.update'), companyProfileInput([
            'logo' => UploadedFile::fake()->image('logo.png', 200, 200),
            'status' => 'suspended',
        ]))
        ->assertRedirect(route('configuration.company'))
        ->assertSessionHas('success');

    $this->company->refresh();

    expect($this->company->legal_name)->toBe('Horizon Facilities Management L.L.C.')
        ->and($this->company->country_code)->toBe('AE')
        ->and($this->company->default_currency)->toBe('AED')
        ->and($this->company->status)->toBe('active');
    Storage::disk('public')->assertExists(str_replace('/storage/', '', $this->company->logo_url));
});

test('removes the company logo', function () {
    $this->company->update(['logo_url' => '/storage/companies/logo.png']);

    $this->actingAs($this->member)
        ->put(route('configuration.company.update'), companyProfileInput(['remove_logo' => true]))
        ->assertSessionHasNoErrors();

    expect($this->company->refresh()->logo_url)->toBeNull();
});

test('rejects an invalid company profile', function (array $overrides, string $field) {
    $this->actingAs($this->member)
        ->put(route('configuration.company.update'), companyProfileInput($overrides))
        ->assertSessionHasErrors($field);
})->with([
    'missing name' => [['name' => ''], 'name'],
    'a malformed tax number' => [['tax_registration_number' => 'VAT#1234!'], 'tax_registration_number'],
    'unknown time zone' => [['timezone' => 'Mars/Olympus'], 'timezone'],
    'three-letter country' => [['country_code' => 'ARE'], 'country_code'],
]);

test('lists a shared type list with how many of the company\'s records use each', function () {
    $category = MaintenanceCategory::where('slug', 'plumbing')->sole();
    MaintenanceJob::factory()->create(['property_id' => $this->company->properties()->value('id'), 'maintenance_category_id' => $category->id]);

    $this->actingAs($this->member)
        ->get(route('configuration.maintenance-categories'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Configuration/Types')
            ->where('kind', 'maintenanceCategory')
            ->where('canManage', false)
            ->where('types.0.slug', $category->slug)
            ->where('types.0.usage', 1)
            ->where('types.0.inUse', true)
        );
});

test('lets an admin add a type, with a slug from its name', function () {
    $this->actingAs($this->admin)
        ->post(route('configuration.maintenance-categories.store'), ['name' => 'Pest Control', 'description' => 'Cockroaches, bed bugs and rodents', 'is_active' => true])
        ->assertSessionHasNoErrors();

    $type = MaintenanceCategory::where('name', 'Pest Control')->sole();

    expect($type->slug)->toBe('pest_control')
        ->and($type->sort_order)->toBe((int) MaintenanceCategory::max('sort_order'));
});

test('keeps a type\'s slug when an admin renames it', function () {
    $type = MaintenanceCategory::where('slug', 'electrical')->sole();

    $this->actingAs($this->admin)
        ->put(route('configuration.maintenance-categories.update', $type), ['name' => 'Electrics', 'sort_order' => 5, 'is_active' => false])
        ->assertSessionHasNoErrors();

    $type->refresh();

    expect($type->name)->toBe('Electrics')
        ->and($type->slug)->toBe('electrical')
        ->and($type->is_active)->toBeFalse();
});

test('refuses to delete a type in use, and deletes one that is not', function () {
    $used = MaintenanceCategory::where('slug', 'plumbing')->sole();
    $unused = MaintenanceCategory::create(['name' => 'Gardening', 'slug' => 'gardening', 'sort_order' => 20]);
    MaintenanceJob::factory()->create(['property_id' => $this->company->properties()->value('id'), 'maintenance_category_id' => $used->id]);

    $this->actingAs($this->admin)
        ->delete(route('configuration.maintenance-categories.destroy', $used))
        ->assertSessionHasErrors('type');

    $this->actingAs($this->admin)
        ->delete(route('configuration.maintenance-categories.destroy', $unused))
        ->assertSessionHasNoErrors();

    expect(MaintenanceCategory::whereKey($used->id)->exists())->toBeTrue()
        ->and(MaintenanceCategory::whereKey($unused->id)->exists())->toBeFalse();
});

test('only admins can change the shared type lists', function () {
    $type = MaintenanceCategory::firstOrFail();

    $this->actingAs($this->member)->post(route('configuration.maintenance-categories.store'), ['name' => 'Cabin'])->assertForbidden();
    $this->actingAs($this->member)->put(route('configuration.maintenance-categories.update', $type), ['name' => 'Renamed'])->assertForbidden();
    $this->actingAs($this->member)->delete(route('configuration.maintenance-categories.destroy', $type))->assertForbidden();
});

test('a super admin adds an entry on its own page that only their company sees, and changes only their own', function () {
    $superAdmin = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);
    $builtIn = MaintenanceCategory::where('slug', 'plumbing')->sole();

    $this->actingAs($superAdmin)
        ->get(route('configuration.maintenance-categories.create'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->component('Configuration/TypeForm')->where('kind', 'maintenanceCategory')->where('type', null));

    $this->actingAs($superAdmin)
        ->post(route('configuration.maintenance-categories.store'), ['name' => 'Pest Control'])
        ->assertRedirect(route('configuration.maintenance-categories'));

    $own = MaintenanceCategory::withoutGlobalScopes()->where('name', 'Pest Control')->sole();

    expect($own->company_id)->toBe($this->company->id);

    $this->actingAs($superAdmin)->get(route('configuration.maintenance-categories.edit', $own))->assertOk();
    $this->actingAs($superAdmin)->get(route('configuration.maintenance-categories.edit', $builtIn))->assertForbidden();
    $this->actingAs($superAdmin)->put(route('configuration.maintenance-categories.update', $builtIn), ['name' => 'Renamed'])->assertForbidden();

    $otherAdmin = User::factory()->create(['company_id' => Company::factory()->create()->id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);

    $this->actingAs($otherAdmin)
        ->get(route('configuration.maintenance-categories'))
        ->assertInertia(fn (Assert $page) => $page->where('types', fn ($types) => collect($types)->doesntContain('name', 'Pest Control')));
    $this->actingAs($otherAdmin)->get(route('configuration.maintenance-categories.edit', $own))->assertNotFound();
    $this->actingAs($otherAdmin)->post(route('configuration.maintenance-categories.store'), ['name' => 'Pest Control'])->assertSessionHasNoErrors();
});

test('has no property or room type pages, nor permissions for them', function () {
    $this->actingAs($this->admin)->get('/configuration/property-types')->assertNotFound();
    $this->actingAs($this->admin)->get('/configuration/room-types')->assertNotFound();

    expect(User::allPermissions())->not->toContain('property_types.view')
        ->and(User::allPermissions())->not->toContain('room_types.view');
});

test('users without a company cannot open the company profile', function () {
    $this->actingAs(User::factory()->create(['company_id' => null]))
        ->get(route('configuration.company'))
        ->assertForbidden();
});
