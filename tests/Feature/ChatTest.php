<?php

use App\Events\ChatActivity;
use App\Http\Middleware\ActAsChosenCompany;
use App\Models\ChatConversation;
use App\Models\ChatMessage;
use App\Models\Company;
use App\Models\StaffMember;
use App\Models\User;
use App\Models\UserRole;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->company = Company::factory()->create();
    $this->user = chatUser($this->company, ['name' => 'Aisha']);
    $this->colleague = chatUser($this->company, ['name' => 'Bilal']);
    $this->outsider = chatUser(Company::factory()->create(), ['name' => 'Outsider']);
});

function chatUser(Company $company, array $attributes = []): User
{
    return User::factory()->create(['company_id' => $company->id, 'user_role_id' => UserRole::builtIn(UserRole::OFFICE_ADMIN)->id, ...$attributes]);
}

/**
 * Who each live event of the request was sent to, sorted.
 *
 * @return list<string>
 */
function chatChannels(ChatActivity $event): array
{
    return collect($event->broadcastOn())->map->name->sort()->values()->all();
}

/**
 * The status answered when `$user`'s page asks to listen to `$channel`.
 */
function listenTo(User $user, string $channel): int
{
    return test()->actingAs($user)->postJson('/broadcasting/auth', ['socket_id' => '1234.5678', 'channel_name' => $channel])->getStatusCode();
}

test('gives a new company its room, with everyone in it', function () {
    $this->actingAs($this->user)->postJson(route('chat.store', 'room'), ['body' => 'Welcome all'])->assertCreated();

    $this->actingAs($this->colleague)->getJson(route('chat.index'))
        ->assertOk()
        ->assertJsonPath('people.*.name', ['Aisha', 'Bilal'])
        ->assertJsonPath('threads.0.id', 'room')
        ->assertJsonPath('threads.0.unread', 1)
        ->assertJsonPath('threads.0.last.body', 'Welcome all');

    $this->actingAs($this->colleague)->getJson(route('chat.messages', 'room'))->assertJsonPath('messages.0.userId', $this->user->id);
});

test('names the super admins of the company, and whose chat it is', function () {
    chatUser($this->company, ['name' => 'Owner', 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);
    $campBoss = chatUser($this->company, ['name' => 'Camp boss', 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id]);

    $people = $this->actingAs($campBoss)->getJson(route('chat.index'))
        ->assertOk()
        ->assertJsonPath('me', ['userId' => $campBoss->id, 'companyId' => $this->company->id])
        ->json('people');

    expect(collect($people)->where('isSuperAdmin', true)->pluck('name')->all())->toBe(['Owner']);
});

test('carries messages between two colleagues, and nobody else sees them', function () {
    $third = chatUser($this->company);

    $this->actingAs($this->user)->postJson(route('chat.store', $this->colleague->id), ['body' => 'Just us'])->assertCreated();
    $this->actingAs($this->colleague)->postJson(route('chat.store', $this->user->id), ['body' => 'Yes'])->assertCreated();

    $this->actingAs($this->user)->getJson(route('chat.messages', $this->colleague->id))->assertJsonPath('messages.*.body', ['Just us', 'Yes']);
    expect(ChatConversation::count())->toBe(1);

    $this->actingAs($third)->getJson(route('chat.index'))->assertJsonPath('threads', []);
    $this->actingAs($third)->getJson(route('chat.messages', $this->colleague->id))->assertJsonPath('messages', []);
});

test('shows nothing of another company, and refuses to write to its people', function () {
    $this->actingAs($this->outsider)->postJson(route('chat.store', 'room'), ['body' => 'Their secret'])->assertCreated();

    $response = $this->actingAs($this->user)->getJson(route('chat.index'))->assertOk();
    expect($response->getContent())->not->toContain('Outsider')->not->toContain('Their secret');
    $this->actingAs($this->user)->getJson(route('chat.messages', 'room'))->assertJsonPath('messages', []);

    $this->actingAs($this->user)->postJson(route('chat.store', $this->outsider->id), ['body' => 'Hello'])->assertNotFound();
    $this->actingAs($this->user)->getJson(route('chat.messages', $this->outsider->id))->assertNotFound();
    $this->actingAs($this->user)->postJson(route('chat.read', $this->outsider->id), ['message_id' => 1])->assertNotFound();
    $this->actingAs($this->user)->postJson(route('chat.typing', $this->outsider->id))->assertNotFound();

    // Nor when the request names a company or an author of its own choosing.
    $this->actingAs($this->user)->postJson(route('chat.store', 'room'), ['body' => 'Mine', 'company_id' => $this->outsider->company_id, 'user_id' => $this->outsider->id])->assertCreated();
    expect(ChatMessage::latest('id')->first())->user_id->toBe($this->user->id)->conversation->company_id->toBe($this->company->id);
});

test('refuses a conversation across companies in the models too', function () {
    expect(fn () => ChatConversation::between($this->user, $this->outsider))->toThrow(AuthorizationException::class)
        ->and(fn () => ChatConversation::roomOf($this->company->id)->say($this->outsider, 'Hi'))->toThrow(AuthorizationException::class)
        ->and(ChatMessage::count())->toBe(0);
});

test('sends live messages only to the people they are for', function () {
    $third = chatUser($this->company);
    // A camp boss, who sees no staff of other camps, must still not reach one who left.
    $this->user->forceFill(['user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id])->save();
    chatUser($this->company, ['is_active' => false]);
    StaffMember::factory()->create(['company_id' => $this->company->id, 'user_id' => chatUser($this->company)->id, 'left_on' => today()->subDay()]);
    Event::fake([ChatActivity::class]);

    $this->actingAs($this->user->fresh())->postJson(route('chat.store', 'room'), ['body' => 'All'])->assertCreated();
    $this->actingAs($this->user)->postJson(route('chat.store', $this->colleague->id), ['body' => 'You'])->assertCreated();

    $sent = Event::dispatched(ChatActivity::class)->map(fn (array $arguments) => chatChannels($arguments[0]))->all();

    expect($sent)->toBe([
        ["private-chat.user.{$this->user->id}", "private-chat.user.{$this->colleague->id}", "private-chat.user.{$third->id}"],
        ["private-chat.user.{$this->user->id}", "private-chat.user.{$this->colleague->id}"],
    ]);
});

test('lets a page listen only to its own person and company', function () {
    config()->set('broadcasting.default', 'reverb');
    config()->set('broadcasting.connections.reverb.key', 'key');
    config()->set('broadcasting.connections.reverb.secret', 'secret');
    config()->set('broadcasting.connections.reverb.app_id', '1');
    require base_path('routes/channels.php');

    expect(listenTo($this->user, "private-chat.user.{$this->user->id}"))->toBe(200)
        ->and(listenTo($this->user, "private-chat.user.{$this->colleague->id}"))->toBe(403)
        ->and(listenTo($this->user, "private-chat.user.{$this->outsider->id}"))->toBe(403)
        ->and(listenTo($this->user, "presence-chat.company.{$this->company->id}"))->toBe(200)
        ->and(listenTo($this->user, "presence-chat.company.{$this->outsider->company_id}"))->toBe(403);
});

test('keeps the parent super admin out of the chat of a company they opened', function () {
    $admin = User::factory()->admin()->create(['company_id' => $this->outsider->company_id]);
    ChatConversation::roomOf($this->company->id)->say($this->user, 'Private to us');

    $this->actingAs($admin)->getJson(route('chat.index'))->assertOk();

    $elsewhere = [ActAsChosenCompany::SESSION_KEY => $this->company->id];
    $this->actingAs($admin)->withSession($elsewhere)->getJson(route('chat.index'))->assertForbidden();
    $this->actingAs($admin)->withSession($elsewhere)->getJson(route('chat.messages', 'room'))->assertForbidden();
    $this->actingAs($admin)->withSession($elsewhere)->postJson(route('chat.store', 'room'), ['body' => 'Hi'])->assertForbidden();
    $this->actingAs($admin)->withSession($elsewhere)->get(route('help'))->assertInertia(fn (Assert $page) => $page->where('chat', null));
});

test('stops messages to someone switched off, and keeps what was said', function () {
    ChatConversation::between($this->user, $this->colleague)->say($this->colleague, 'Before I left');
    $this->colleague->forceFill(['is_active' => false])->save();

    $this->actingAs($this->user)->postJson(route('chat.store', $this->colleague->id), ['body' => 'Still there?'])->assertForbidden();
    $this->actingAs($this->user)->getJson(route('chat.messages', $this->colleague->id))->assertJsonPath('messages.*.body', ['Before I left']);
    $this->actingAs($this->user)->getJson(route('chat.index'))->assertJsonPath('people.1.isActive', false);
});

test('counts what is unread until it is read, not what was said before joining', function () {
    $this->travel(-1)->days();
    $early = ChatConversation::roomOf($this->company->id)->say($this->user, 'Old news');
    $this->travelBack();
    $newcomer = chatUser($this->company);
    $latest = $early->conversation->say($this->user, 'New news');

    $this->actingAs($newcomer)->getJson(route('chat.index'))->assertJsonPath('threads.0.unread', 1);
    $this->actingAs($newcomer)->postJson(route('chat.read', 'room'), ['message_id' => $latest->id + 50])->assertNoContent();
    $this->actingAs($newcomer)->getJson(route('chat.index'))->assertJsonPath('threads.0.unread', 0);

    expect($early->conversation->reads()->where('user_id', $newcomer->id)->value('last_read_message_id'))->toBe($latest->id);
});

test('reads a long conversation a page at a time', function () {
    $messages = ChatMessage::factory()->count(35)->create(['user_id' => $this->user->id]);

    $this->actingAs($this->colleague)->getJson(route('chat.messages', 'room'))
        ->assertJsonCount(30, 'messages')->assertJsonPath('hasMore', true)->assertJsonPath('messages.29.id', $messages->last()->id);
    $this->actingAs($this->colleague)->getJson(route('chat.messages', ['room', 'before' => $messages[5]->id]))
        ->assertJsonCount(5, 'messages')->assertJsonPath('hasMore', false);
});

test('keeps messages encrypted in the database and refuses empty or huge ones', function () {
    $this->actingAs($this->user)->postJson(route('chat.store', 'room'), ['body' => 'The safe code is 4711'])->assertCreated();
    expect(DB::table('chat_messages')->value('body'))->not->toContain('4711');

    $this->actingAs($this->user)->postJson(route('chat.store', 'room'), ['body' => '   '])->assertJsonValidationErrorFor('body');
    $this->actingAs($this->user)->postJson(route('chat.store', 'room'), ['body' => str_repeat('a', ChatMessage::MAX_LENGTH + 1)])->assertJsonValidationErrorFor('body');
    auth()->logout();
    $this->postJson(route('chat.store', 'room'), ['body' => 'Hi'])->assertUnauthorized();
});
