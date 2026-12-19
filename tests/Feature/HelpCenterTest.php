<?php

use App\Models\Company;
use App\Models\HelpFile;
use App\Models\HelpGuide;
use App\Models\User;
use App\Models\UserRole;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

/**
 * A user with `$role` (a UserRole slug) in a company of their own.
 */
function helpReader(string $role): User
{
    return User::factory()->create(['company_id' => Company::factory(), 'user_role_id' => UserRole::builtIn($role)->id]);
}

test('offers each user only the guides of pages they may open', function () {
    HelpGuide::factory()->create(['key' => 'rooms', 'access' => 'rooms.view']);
    $payroll = HelpGuide::factory()->create(['key' => 'payroll', 'access' => 'payroll.view']);
    $companies = HelpGuide::factory()->create(['key' => 'companies', 'access' => 'admin']);
    HelpFile::factory()->for($payroll, 'guide')->create(['path' => 'help/payroll-en.mp4']);
    Storage::fake('local')->put('help/payroll-en.mp4', 'video');
    $campBoss = helpReader(UserRole::CAMP_BOSS);

    $this->actingAs($campBoss)->get(route('help'))->assertInertia(fn (Assert $page) => $page
        ->component('Help/Index')
        ->has('guides', 1)
        ->where('guides.0.key', 'rooms')
    );
    $this->actingAs($campBoss)->get(route('help.show', $payroll))->assertNotFound();
    $this->actingAs($campBoss)->get(route('help.show', $companies))->assertNotFound();
    $this->actingAs($campBoss)->get(route('help.file', 'payroll-en.mp4'))->assertNotFound();

    $this->actingAs(helpReader(UserRole::SUPER_ADMIN))->get(route('help.file', 'payroll-en.mp4'))->assertOk();
});

test('gives every page its own video, or the video of the whole app', function () {
    HelpGuide::factory()->create(['key' => 'getting-started']);
    HelpGuide::factory()->create(['key' => 'contracts', 'access' => 'contracts.view', 'routes' => ['help.*']]);
    HelpGuide::factory()->create(['key' => 'help', 'routes' => ['help']]);
    $user = helpReader(UserRole::SUPER_ADMIN);

    $this->actingAs($user)->get(route('help'))->assertInertia(fn (Assert $page) => $page->where('pageGuide.key', 'help'));
    $this->actingAs($user)->get(route('help.show', 'help'))->assertInertia(fn (Assert $page) => $page->where('pageGuide.key', 'contracts'));
    $this->actingAs($user)->get(route('profile.edit'))->assertInertia(fn (Assert $page) => $page->where('pageGuide.key', 'getting-started'));
});

test('shows the team email and, once it is set, the WhatsApp number', function (?string $number, ?string $link) {
    config()->set('services.support', ['email' => 'support@estatecamp.test', 'whatsapp' => $number]);

    $this->actingAs(User::factory()->create())->get(route('help'))->assertInertia(fn (Assert $page) => $page
        ->where('contact', ['email' => 'support@estatecamp.test', 'whatsapp' => $link, 'whatsappNumber' => $number])
    );
})->with([
    'a number' => ['+971 50 123 4567', '971501234567'],
    'no number yet' => [null, null],
]);

test('plays a video in parts, so it can be skipped through', function () {
    HelpFile::factory()->create(['path' => 'help/rooms-en.mp4']);
    Storage::fake('local')->put('help/rooms-en.mp4', '0123456789');

    $this->actingAs(User::factory()->create())
        ->get(route('help.file', 'rooms-en.mp4'), ['Range' => 'bytes=2-5'])
        ->assertStatus(206)
        ->assertHeader('Content-Range', 'bytes 2-5/10');
});

test('saves the guides with their videos and documents, and again without doubling them', function () {
    Storage::fake('local');
    $folder = storage_path('framework/testing/help-'.Str::random(8));
    File::ensureDirectoryExists($folder);
    File::put("{$folder}/rooms-en.mp4", 'video');
    File::put("{$folder}/rooms-en.webp", 'cover');
    File::put("{$folder}/rooms-en.vtt", 'captions');
    File::put("{$folder}/rooms-en.json", '{"duration": 61.4, "chapters": [4.5, 12]}');
    File::put("{$folder}/rooms-ar.pdf", 'document');

    $this->artisan('help:sync', ['--files' => $folder])->assertSuccessful();
    $this->artisan('help:sync', ['--files' => $folder])->assertSuccessful();
    File::deleteDirectory($folder);

    $rooms = HelpGuide::query()->where('key', 'rooms')->sole();
    $video = $rooms->files()->where('kind', 'video')->sole();

    expect($rooms->files()->count())->toBe(2)
        ->and($video->link)->toBe('/help/files/rooms-en.mp4')
        ->and($video->duration_seconds)->toBe(61)
        ->and($video->chapters)->toEqual([4.5, 12]);
    Storage::disk('local')->assertExists(['help/rooms-en.mp4', 'help/rooms-en.webp', 'help/rooms-en.vtt', 'help/rooms-ar.pdf']);
});

test('writes every guide for a real page, in both languages', function () {
    $permissions = helpReader(UserRole::SUPER_ADMIN)->permissionKeys();
    $routes = array_keys(Route::getRoutes()->getRoutesByName());

    foreach (File::json(resource_path('help/guides.json')) as $guide) {
        expect($guide['access'])->toBeIn(['any', 'self', 'admin', ...$permissions]);

        foreach ($guide['routes'] as $pattern) {
            expect(array_filter($routes, fn (string $name) => Str::is($pattern, $name)))->not->toBeEmpty("{$guide['key']} names no route with {$pattern}");
        }

        foreach ([$guide['title'], $guide['summary'], ...array_column($guide['steps'], 'title'), ...array_column($guide['steps'], 'text'), ...$guide['tips']] as $words) {
            expect($words['en'])->not->toBeEmpty()->and($words['ar'])->toMatch('/\p{Arabic}/u');
        }
    }
});
