<?php

use App\Models\DemoRequest;
use App\Models\User;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    config(['services.website.token' => 'website-test-token']);
});

/**
 * What the website sends when someone books a demo.
 *
 * @return array<string, string>
 */
function demoRequestPayload(array $overrides = []): array
{
    return [
        'name' => 'Omar Haddad',
        'email' => 'omar@gulfbuilders.test',
        'phone' => '+971 50 123 4567',
        'company' => 'Gulf Builders',
        'rooms' => '51_to_200',
        'message' => 'We run two camps in Jebel Ali.',
        ...$overrides,
    ];
}

test('the website saves a demo request with its token', function () {
    $response = $this
        ->withToken('website-test-token')
        ->postJson(route('api.v1.demo-requests.store'), demoRequestPayload());

    $response->assertCreated()
        ->assertJsonPath('data.status', 'new');

    $demoRequest = DemoRequest::sole();

    expect($demoRequest->only(['name', 'email', 'company', 'rooms', 'status']))->toBe([
        'name' => 'Omar Haddad',
        'email' => 'omar@gulfbuilders.test',
        'company' => 'Gulf Builders',
        'rooms' => '51_to_200',
        'status' => 'new',
    ])->and($demoRequest->contacted_at)->toBeNull();
});

test('a request without the website token is refused', function (?string $token) {
    $request = $token === null ? $this : $this->withToken($token);

    $request->postJson(route('api.v1.demo-requests.store'), demoRequestPayload())->assertUnauthorized();

    expect(DemoRequest::count())->toBe(0);
})->with([
    'no token' => [null],
    'wrong token' => ['someone-else'],
]);

test('nothing gets through while no website token is configured', function () {
    config(['services.website.token' => null]);

    $this->withToken('')
        ->postJson(route('api.v1.demo-requests.store'), demoRequestPayload())
        ->assertUnauthorized();
});

test('a demo request needs a name, a real email, a phone, a company and a room range', function () {
    $response = $this
        ->withToken('website-test-token')
        ->postJson(route('api.v1.demo-requests.store'), demoRequestPayload([
            'name' => '',
            'email' => 'not-an-email',
            'phone' => 'call me',
            'company' => '',
            'rooms' => 'thousands',
        ]));

    $response->assertUnprocessable()
        ->assertJsonValidationErrors(['name', 'email', 'phone', 'company', 'rooms']);

    expect(DemoRequest::count())->toBe(0);
});

test('the message is optional', function () {
    $this->withToken('website-test-token')
        ->postJson(route('api.v1.demo-requests.store'), demoRequestPayload(['message' => null]))
        ->assertCreated();

    expect(DemoRequest::sole()->message)->toBeNull();
});

test('guests are sent to log in and regular users are kept out of demo requests', function () {
    $this->get(route('admin.demo-requests.index'))->assertRedirect(route('login'));

    $this->actingAs(User::factory()->create())
        ->get(route('admin.demo-requests.index'))
        ->assertForbidden();
});

test('platform admins see demo requests, newest first, with how many stand at each status', function () {
    DemoRequest::factory()->create(['name' => 'Older', 'created_at' => now()->subDays(2)]);
    DemoRequest::factory()->create(['name' => 'Newest', 'created_at' => now()]);
    DemoRequest::factory()->contacted()->create(['name' => 'Called', 'created_at' => now()->subDay()]);

    $this->actingAs(User::factory()->admin()->create())
        ->get(route('admin.demo-requests.index'))
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Admin/DemoRequests')
            ->where('counts', ['all' => 3, 'new' => 2, 'contacted' => 1, 'closed' => 0])
            ->where('filters', ['status' => 'all', 'perPage' => 10])
            ->has('requests.data', 3)
            ->where('requests.data.0.name', 'Newest')
            ->where('requests.data.1.name', 'Called')
            ->where('requests.data.2.name', 'Older'));
});

test('platform admins can show only the requests at one status', function () {
    DemoRequest::factory()->count(2)->create();
    DemoRequest::factory()->contacted()->create(['name' => 'Called']);

    $this->actingAs(User::factory()->admin()->create())
        ->get(route('admin.demo-requests.index', ['status' => 'contacted']))
        ->assertInertia(fn (Assert $page) => $page
            ->where('filters.status', 'contacted')
            ->where('counts.all', 3)
            ->has('requests.data', 1)
            ->where('requests.data.0.name', 'Called'));
});

test('platform admins move a request along and the first contact is remembered', function () {
    $admin = User::factory()->admin()->create();
    $demoRequest = DemoRequest::factory()->create();

    $this->actingAs($admin)
        ->patch(route('admin.demo-requests.update', $demoRequest), ['status' => 'contacted'])
        ->assertRedirect()
        ->assertSessionHas('success');

    $contactedAt = $demoRequest->fresh()->contacted_at;

    expect($demoRequest->fresh()->status)->toBe('contacted')
        ->and($contactedAt)->not->toBeNull();

    $this->travel(2)->days();

    $this->actingAs($admin)->patch(route('admin.demo-requests.update', $demoRequest), ['status' => 'closed']);

    expect($demoRequest->fresh()->status)->toBe('closed')
        ->and($demoRequest->fresh()->contacted_at->equalTo($contactedAt))->toBeTrue();

    $this->actingAs($admin)->patch(route('admin.demo-requests.update', $demoRequest), ['status' => 'new']);

    expect($demoRequest->fresh()->contacted_at)->toBeNull();
});

test('a request can only be moved to a known status, and only by a platform admin', function () {
    $demoRequest = DemoRequest::factory()->create();

    $this->actingAs(User::factory()->admin()->create())
        ->patch(route('admin.demo-requests.update', $demoRequest), ['status' => 'won'])
        ->assertSessionHasErrors('status');

    $this->actingAs(User::factory()->create())
        ->patch(route('admin.demo-requests.update', $demoRequest), ['status' => 'closed'])
        ->assertForbidden();

    expect($demoRequest->fresh()->status)->toBe('new');
});
