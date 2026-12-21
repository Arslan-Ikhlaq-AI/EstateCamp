<?php

use App\Models\Company;
use App\Models\Quotation;
use App\Models\User;
use App\Models\UserRole;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->company = Company::factory()->create();
});

test('opens the quotation pages and Scout to a company’s admins', function () {
    $officeAdmin = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::OFFICE_ADMIN)->id]);
    $quotation = Quotation::factory()->create(['company_id' => $this->company->id]);

    $this->actingAs($officeAdmin)->get(route('quotations.index'))->assertInertia(fn (Assert $page) => $page->component('Quotations/Index'));
    $this->actingAs($officeAdmin)->get(route('quotations.history'))->assertInertia(fn (Assert $page) => $page->component('Quotations/History'));
    $this->actingAs($officeAdmin)->get(route('quotations.create'))->assertInertia(fn (Assert $page) => $page->component('Quotations/Create'));
    $this->actingAs($officeAdmin)->get(route('quotations.show', $quotation))->assertInertia(fn (Assert $page) => $page->component('Quotations/Show'));
    $this->actingAs($officeAdmin)->get(route('quotations.edit', $quotation))->assertInertia(fn (Assert $page) => $page->component('Quotations/Editor'));
    $this->actingAs($officeAdmin)->get(route('quotation-types.index'))->assertInertia(fn (Assert $page) => $page->component('Quotations/Types/Index'));
    $this->actingAs($officeAdmin)->get(route('quotation-types.create'))->assertInertia(fn (Assert $page) => $page->component('Quotations/Types/Form'));
    $this->actingAs($officeAdmin)->get(route('assistant'))->assertInertia(fn (Assert $page) => $page->component('Assistant/Index'));
});

test('keeps quotations from camp bosses, and quotations and Scout from companies that switched them off', function () {
    $campBoss = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id]);
    $superAdmin = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);

    $this->actingAs($campBoss)->get(route('quotations.index'))->assertForbidden();
    $this->actingAs($campBoss)->get(route('quotation-types.index'))->assertForbidden();
    $this->actingAs($campBoss)->get(route('assistant'))->assertOk();

    $this->company->forceFill(['disabled_features' => ['quotations', 'assistant']])->save();

    $this->actingAs($superAdmin)->get(route('quotations.create'))->assertForbidden();
    $this->actingAs($superAdmin)->get(route('quotation-types.index'))->assertForbidden();
    $this->actingAs($superAdmin)->get(route('assistant'))->assertForbidden();
});
