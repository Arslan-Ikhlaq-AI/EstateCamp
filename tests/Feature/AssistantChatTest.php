<?php

use App\Ai\Agents\EcScout;
use App\Http\Middleware\ActAsChosenCompany;
use App\Models\AssistantChat;
use App\Models\AssistantDraft;
use App\Models\AssistantQuestion;
use App\Models\AssistantSetting;
use App\Models\Client;
use App\Models\Company;
use App\Models\Contract;
use App\Models\Property;
use App\Models\Quotation;
use App\Models\QuotationType;
use App\Models\Room;
use App\Models\User;
use App\Models\UserRole;
use Inertia\Testing\AssertableInertia as Assert;
use Laravel\Ai\AnonymousAgent;
use Laravel\Ai\Exceptions\ProviderOverloadedException;
use Laravel\Ai\Responses\Data\ToolCall;

/**
 * Ask ECScout as `$user` and read every event it sent, by its type.
 *
 * @return array<string, list<array<string, mixed>>>
 */
function askScout(User $user, string $question, ?string $chat = null): array
{
    $content = test()->actingAs($user)->postJson(route('assistant.ask'), ['question' => $question, 'chat' => $chat])->assertOk()->streamedContent();

    return collect(explode("\n\n", trim($content)))->map(fn (string $line) => json_decode(substr($line, 6), true, flags: JSON_THROW_ON_ERROR))->groupBy('type')->toArray();
}

beforeEach(function () {
    $this->company = Company::factory()->create();
    $this->admin = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);
});

test('answers as it goes, keeps the chat and goes on with it', function () {
    EcScout::fake([new ToolCall('1', 'properties_search', []), 'You have no properties.', 'Add one first.']);

    $events = askScout($this->admin, 'How many properties do I have?');
    $chatId = $events['chat'][0]['chat']['id'];

    expect($events['tool'][0]['name'])->toBe('properties_search')
        ->and(collect($events['text'])->pluck('text')->join(''))->toBe('You have no properties.')
        ->and($events['done'][0]['message'])->toMatchArray(['role' => 'assistant', 'text' => 'You have no properties.', 'tools' => ['properties_search'], 'drafts' => []])
        ->and($events['left'][0]['questions'])->toBe(['count' => config('assistant.daily_questions') - 1, 'per' => 'day'])
        ->and(AssistantQuestion::sole()->status)->toBe('answered');

    expect(askScout($this->admin, 'What now?', $chatId)['chat'][0]['chat']['id'])->toBe($chatId);

    $this->getJson(route('assistant.chats.show', $chatId))->assertOk()
        ->assertJsonPath('messages.*.text', ['How many properties do I have?', 'You have no properties.', 'What now?', 'Add one first.']);
    $this->get(route('assistant'))->assertInertia(fn (Assert $page) => $page
        ->component('Assistant/Index')->has('chats', 1)->where('chats.0.title', 'How many properties do I have?')->has('tools', 14)->has('server.readTools', 12));
});

test('keeps a chat to the one who wrote it, in the company it was about', function () {
    EcScout::fake(['Hello.']);
    $chatId = askScout($this->admin, 'Hello')['chat'][0]['chat']['id'];
    $colleague = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);

    $this->actingAs($colleague)->getJson(route('assistant.chats.show', $chatId))->assertNotFound();
    $this->postJson(route('assistant.ask'), ['question' => 'Go on', 'chat' => $chatId])->assertNotFound();
    $this->patchJson(route('assistant.chats.update', $chatId), ['pinned' => true])->assertNotFound();
    $this->deleteJson(route('assistant.chats.destroy', $chatId))->assertNotFound();

    // The parent super admin's chats inside a company stay with that company.
    $parent = User::factory()->create(['company_id' => Company::factory()->create()->id, 'is_admin' => true]);
    $elsewhere = $this->actingAs($parent)->withSession([ActAsChosenCompany::SESSION_KEY => $this->company->id]);
    $elsewhere->postJson(route('assistant.ask'), ['question' => 'Hello'])->assertOk()->streamedContent();
    expect(AssistantChat::query()->where('participant_id', $parent->id)->sole()->company_id)->toBe($this->company->id);
    $this->actingAs($parent->fresh())->withSession([ActAsChosenCompany::SESSION_KEY => null])->get(route('assistant'))->assertInertia(fn (Assert $page) => $page->has('chats', 0));
});

test('pins, rates and deletes a chat', function () {
    EcScout::fake(['Hello.']);
    $events = askScout($this->admin, 'Hello');
    $chatId = $events['chat'][0]['chat']['id'];

    $this->patchJson(route('assistant.chats.update', $chatId), ['pinned' => true])->assertJsonPath('chat.isPinned', true);
    $this->putJson(route('assistant.chats.rate', [$chatId, $events['done'][0]['message']['id']]), ['rating' => 'bad'])->assertOk();
    $this->getJson(route('assistant.chats.show', $chatId))->assertJsonPath('messages.1.rating', 'bad');
    $this->deleteJson(route('assistant.chats.destroy', $chatId))->assertOk();
    $this->assertDatabaseEmpty('agent_conversations')->assertDatabaseEmpty('agent_conversation_messages');
});

test('says so when the AI is busy, without counting the question, and stops at the limit', function () {
    EcScout::fake(fn () => throw new ProviderOverloadedException('Busy'));
    $events = askScout($this->admin, 'Hello');

    expect($events['error'][0]['reason'])->toBe('busy')
        ->and($events['left'][0]['questions'])->toBe(['count' => config('assistant.daily_questions'), 'per' => 'day']);
    $this->get(route('assistant'))->assertInertia(fn (Assert $page) => $page->has('chats', 0));

    $this->company->forceFill(['assistant_monthly_questions' => 0])->save();
    $this->postJson(route('assistant.ask'), ['question' => 'Hello'])->assertJsonValidationErrorFor('question');
});

test('fills in a quotation that only the user can save', function () {
    $type = QuotationType::factory()->create(['company_id' => $this->company->id, 'template_html' => '<p>{{client_name}} rents {{rooms}} rooms at {{Monthly rent}}.</p>']);
    Client::factory()->create(['company_id' => $this->company->id, 'client_type' => 'company', 'name' => 'Al Noor', 'phone' => '+971 50 111 2222']);
    EcScout::fake([
        new ToolCall('1', 'quotation_prepare', ['type' => $type->name, 'name' => 'Rooms for Al Noor', 'recipient_kind' => 'company', 'recipient_name' => 'al noor', 'blanks' => [['blank' => 'rooms', 'value' => '20']]]),
        'It is ready to check.',
    ]);

    $card = askScout($this->admin, 'Make a quotation')['done'][0]['message']['drafts'][0];

    expect($card)->toMatchArray(['kind' => 'quotation', 'title' => 'Rooms for Al Noor', 'for' => 'Al Noor', 'missing' => ['Monthly rent']])
        ->and(Quotation::count())->toBe(0);
    $this->get($card['page'])->assertInertia(fn (Assert $page) => $page
        ->component('Quotations/Editor')->where('quotation', null)->where('prepared.blanks', ['rooms' => '20'])->where('prepared.recipient_phone', '+971 50 111 2222'));

    // Nobody else can open what was prepared.
    $colleague = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);
    $this->actingAs($colleague)->get($card['page'])->assertInertia(fn (Assert $page) => $page->where('prepared', null));
});

test('fills in a contract for empty units only, and it passes the form’s own checks', function () {
    $client = Client::factory()->create(['company_id' => $this->company->id, 'client_type' => 'company', 'name' => 'Al Noor', 'status' => 'active']);
    $property = Property::factory()->create(['company_id' => $this->company->id, 'name' => 'Camp One']);
    $room = Room::factory()->create(['property_id' => $property->id, 'room_number' => '101', 'status' => 'active', 'is_occupied' => false]);
    $let = Room::factory()->create(['property_id' => $property->id, 'room_number' => '102', 'status' => 'active', 'is_occupied' => true]);
    $call = fn (string $id, string $number) => new ToolCall($id, 'contract_prepare', [
        'client_name' => 'Al Noor', 'start_date' => '2027-01-01', 'end_date' => '2027-12-31', 'monthly_rent' => 2500, 'people_count' => 4, 'payments_per_year' => 4,
        'units' => [['property' => 'Camp One', 'kind' => 'room', 'number' => $number]],
    ]);
    EcScout::fake([$call('1', $let->room_number), $call('2', $room->room_number), 'It is ready to check.']);

    $drafts = askScout($this->admin, 'Make a contract')['done'][0]['message']['drafts'];

    expect($drafts)->toHaveCount(1)->and(AssistantDraft::count())->toBe(1)->and(Contract::count())->toBe(0);

    $prepared = $this->get($drafts[0]['page'])->assertInertia(fn (Assert $page) => $page->component('Contracts/Form'))->viewData('page')['props']['prepared'];
    expect($prepared['client_id'])->toBe($client->id);

    $this->post(route('contracts.store'), [...$prepared, 'payment_terms_days' => 7])->assertSessionHasNoErrors();
    expect(Contract::sole()->lines()->sole()->room_id)->toBe($room->id);
});

test('lets another AI app read with a key, until the key or its maker’s access ends', function () {
    $tools = fn (?string $key) => $this->withHeaders($key === null ? [] : ['Authorization' => "Bearer {$key}"])
        ->postJson('/mcp', ['jsonrpc' => '2.0', 'id' => 1, 'method' => 'tools/list', 'params' => (object) []]);
    $forget = fn () => app('auth')->forgetGuards();

    $tools(null)->assertUnauthorized();

    $made = $this->actingAs($this->admin)->postJson(route('assistant.keys.store'), ['name' => 'Claude'])->assertOk();
    $key = $made->json('key');
    $forget();
    expect(collect($tools($key)->assertOk()->json('result.tools'))->pluck('name'))->toHaveCount(12)->toContain('income_report')->not->toContain('contract_prepare');

    $this->company->forceFill(['disabled_features' => ['assistant']])->save();
    $forget();
    $tools($key)->assertForbidden();
    $this->company->forceFill(['disabled_features' => null])->save();

    // A key belongs to its company, and only a super admin may make or delete one.
    $officeAdmin = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::OFFICE_ADMIN)->id]);
    $stranger = User::factory()->create(['company_id' => Company::factory()->create()->id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);
    $id = $made->json('keys.0.id');
    $this->flushHeaders()->actingAs($officeAdmin)->postJson(route('assistant.keys.store'), ['name' => 'Mine'])->assertForbidden();
    $this->actingAs($stranger)->deleteJson(route('assistant.keys.destroy', $id))->assertNotFound();

    $this->actingAs($this->admin)->deleteJson(route('assistant.keys.destroy', $id))->assertJsonCount(0, 'keys');
    $forget();
    $tools($key)->assertUnauthorized();
});

test('lets the platform admin switch the AI, after it has answered', function () {
    config(['ai.providers.gemini.key' => 'g', 'ai.providers.anthropic.key' => 'a', 'ai.providers.openai.key' => null, 'ai.default' => 'gemini']);
    $parent = User::factory()->create(['company_id' => $this->company->id, 'is_admin' => true]);
    $save = fn (array $changes = []) => $this->actingAs($parent)->put(route('admin.assistant.update'), [
        'provider' => 'anthropic', 'model' => 'claude-opus-5-5', 'backup_provider' => 'gemini', 'daily_questions' => 20, 'monthly_questions' => 300, 'companies' => [['id' => $this->company->id, 'daily_limit' => 5, 'limit' => 50]], ...$changes,
    ]);

    $this->actingAs($this->admin)->get(route('admin.assistant.edit'))->assertForbidden();
    $save(['provider' => 'openai', 'model' => 'gpt-6.2-sol'])->assertSessionHasErrors('provider');

    AnonymousAgent::fake(fn () => throw new RuntimeException('Wrong key'));
    $save()->assertSessionHasErrors('provider');
    expect(AssistantSetting::count())->toBe(0);

    AnonymousAgent::fake(['OK', 'OK']);
    $save()->assertSessionHasNoErrors();
    expect((new EcScout($this->admin))->provider())->toBe(['anthropic' => 'claude-opus-5-5', 'gemini' => config('ai.providers.gemini.models.text.default')])
        ->and(AssistantQuestion::left($this->company->fresh()))->toBe(['count' => 5, 'per' => 'day'])
        ->and(AssistantQuestion::monthlyLimit($this->company->fresh()))->toBe(50)
        ->and(AssistantSetting::current()->questionsPerDay())->toBe(20);
    $this->get(route('admin.assistant.edit'))->assertInertia(fn (Assert $page) => $page->component('Admin/AssistantSettings')->where('settings.provider', 'anthropic')->has('providers', 3));
});
