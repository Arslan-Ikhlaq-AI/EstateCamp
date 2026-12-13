<?php

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia as Assert;

test('profile page is displayed', function () {
    $user = User::factory()->create();

    $response = $this
        ->actingAs($user)
        ->get('/profile');

    $response->assertOk();
});

test('profile information can be updated', function () {
    $user = User::factory()->create();

    $response = $this
        ->actingAs($user)
        ->patch('/profile', [
            'name' => 'Test User',
            'email' => 'test@example.com',
        ]);

    $response
        ->assertSessionHasNoErrors()
        ->assertRedirect('/profile');

    $user->refresh();

    $this->assertSame('Test User', $user->name);
    $this->assertSame('test@example.com', $user->email);
    $this->assertNull($user->email_verified_at);
});

test('email verification status is unchanged when the email address is unchanged', function () {
    $user = User::factory()->create();

    $response = $this
        ->actingAs($user)
        ->patch('/profile', [
            'name' => 'Test User',
            'email' => $user->email,
        ]);

    $response
        ->assertSessionHasNoErrors()
        ->assertRedirect('/profile');

    $this->assertNotNull($user->refresh()->email_verified_at);
});

test('user can delete their account', function () {
    $user = User::factory()->create();

    $response = $this
        ->actingAs($user)
        ->delete('/profile', [
            'password' => 'password',
        ]);

    $response
        ->assertSessionHasNoErrors()
        ->assertRedirect('/');

    $this->assertGuest();
    $this->assertNull($user->fresh());
});

test('correct password must be provided to delete account', function () {
    $user = User::factory()->create();

    $response = $this
        ->actingAs($user)
        ->from('/profile')
        ->delete('/profile', [
            'password' => 'wrong-password',
        ]);

    $response
        ->assertSessionHasErrors('password')
        ->assertRedirect('/profile');

    $this->assertNotNull($user->fresh());
});

describe('signed-in devices', function () {
    beforeEach(function () {
        config(['session.driver' => 'database']);

        $this->user = User::factory()->create();
        $this->stranger = User::factory()->create();

        $session = fn (string $id, User $user, string $agent, int $minutesAgo) => [
            'id' => $id,
            'user_id' => $user->id,
            'ip_address' => '10.0.0.'.$minutesAgo,
            'user_agent' => $agent,
            'payload' => '',
            'last_activity' => now()->subMinutes($minutesAgo)->timestamp,
        ];

        DB::table('sessions')->insert([
            $session('phone', $this->user, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1', 90),
            $session('laptop', $this->user, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36', 3),
            $session('stranger', $this->stranger, 'Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0', 1),
        ]);
    });

    test('lists the devices the user is signed in on, the latest first', function () {
        $this->actingAs($this->user)
            ->get('/profile')
            ->assertInertia(fn (Assert $page) => $page
                ->component('Profile/Edit')
                ->where('sessions', fn ($sessions) => collect($sessions)->whereIn('ipAddress', ['10.0.0.3', '10.0.0.90'])->map(fn ($device) => [$device['browser'], $device['platform'], $device['isMobile']])->values()->all() === [['Chrome', 'Windows', false], ['Safari', 'iOS', true]])
                ->where('sessions', fn ($sessions) => collect($sessions)->doesntContain('ipAddress', '10.0.0.1'))
            );
    });

    test('signs out every other device once the password is confirmed, and only the user\'s own', function () {
        $this->actingAs($this->user)
            ->from('/profile')
            ->delete('/profile/sessions', ['password' => 'password'])
            ->assertSessionHasNoErrors()
            ->assertRedirect('/profile');

        expect(DB::table('sessions')->whereIn('id', ['phone', 'laptop'])->exists())->toBeFalse()
            ->and(DB::table('sessions')->where('id', 'stranger')->exists())->toBeTrue();
    });

    test('keeps the other devices signed in when the password is wrong', function () {
        $this->actingAs($this->user)
            ->from('/profile')
            ->delete('/profile/sessions', ['password' => 'wrong-password'])
            ->assertSessionHasErrors('password');

        expect(DB::table('sessions')->whereIn('id', ['phone', 'laptop'])->count())->toBe(2);
    });
});
