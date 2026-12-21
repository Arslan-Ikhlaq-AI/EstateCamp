<?php

use App\Ai\Agents\EcScout;
use App\Mcp\Servers\EstateCampServer;
use App\Mcp\Tools\ChequesList;
use App\Mcp\Tools\CompanyTool;
use App\Mcp\Tools\ContractsSearch;
use App\Mcp\Tools\FreeUnits;
use App\Mcp\Tools\GuideSearch;
use App\Mcp\Tools\IncomeReport;
use App\Mcp\Tools\InvoicesList;
use App\Mcp\Tools\OccupancyReport;
use App\Mcp\Tools\PropertiesSearch;
use App\Mcp\Tools\ReceivablesReport;
use App\Models\AssistantQuestion;
use App\Models\AssistantToolCall;
use App\Models\Company;
use App\Models\HeadLease;
use App\Models\User;
use App\Models\UserRole;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\PropertySeeder;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\ValidationException;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;

/**
 * Use `$tool` as `$user`, as ECScout does.
 *
 * @param  class-string<CompanyTool>  $tool
 * @param  array<string, mixed>  $arguments
 */
function useTool(User $user, string $tool, array $arguments = []): Response
{
    test()->actingAs($user);

    return app($tool)->handle(new Request($arguments));
}

/**
 * What `$tool` answered.
 *
 * @param  class-string<CompanyTool>  $tool
 * @param  array<string, mixed>  $arguments
 * @return array<string, mixed>
 */
function toolAnswer(User $user, string $tool, array $arguments = []): array
{
    $response = useTool($user, $tool, $arguments);

    expect($response->isError())->toBeFalse((string) $response->content());

    return json_decode((string) $response->content(), true, flags: JSON_THROW_ON_ERROR);
}

describe('with the demo company', function () {
    beforeEach(function () {
        $this->travelTo(now()->setDate(2026, 10, 22)->setTime(10, 0));
        $this->seed(DatabaseSeeder::class);
        $this->artisan('help:sync');

        $this->admin = User::where('email', 'omar.rahman@horizonfm.test')->sole();
        $this->company = Company::findOrFail($this->admin->company_id);
    });

    test('every tool answers, and its use is noted', function () {
        expect(EstateCampServer::toolsFor($this->admin))->toHaveCount(count(EstateCampServer::TOOLS) + count(EstateCampServer::PREPARE_TOOLS));

        foreach (EstateCampServer::TOOLS as $tool) {
            toolAnswer($this->admin, $tool, $tool === GuideSearch::class ? ['search' => 'add a landlord'] : ['search' => 'a', 'period' => 'this_year']);
        }

        expect(AssistantToolCall::query()->where('outcome', 'answered')->count())->toBe(count(EstateCampServer::TOOLS))
            ->and(AssistantToolCall::query()->first()->only(['company_id', 'user_id']))->toBe(['company_id' => $this->company->id, 'user_id' => $this->admin->id]);
    });

    test('gives the figures the pages show', function () {
        $props = fn (string $route, array $query): array => $this->actingAs($this->admin)->get(route($route, $query))->assertOk()->viewData('page')['props'];

        $income = toolAnswer($this->admin, IncomeReport::class, ['period' => 'this_year']);
        $page = $props('reports.income', ['period' => 'this_year']);
        expect($income['totals']['in'])->toBeGreaterThan(0)
            ->and($income['totals']['in'] + $income['totals']['out'])->toEqualWithDelta(collect($page['statement'])->sum('amount'), 0.01);

        $occupancy = toolAnswer($this->admin, OccupancyReport::class, ['period' => 'this_month']);
        $kinds = collect($props('reports.occupancy', ['period' => 'this_month'])['kinds']);
        expect($occupancy['totals']['total'])->toBe($kinds->sum('total'))
            ->and($occupancy['totals']['occupied'])->toBe($kinds->sum('occupied'))
            ->and($occupancy['totals']['available'])->toBe(toolAnswer($this->admin, FreeUnits::class)['total']);

        $owed = toolAnswer($this->admin, ReceivablesReport::class);
        expect($owed['totals']['total'])->toEqualWithDelta(collect($props('reports.receivables', [])['parties'])->sum('total'), 0.01);
    });

    test('tells what the listed ones add up to apart from the total of all', function () {
        $owed = toolAnswer($this->admin, ReceivablesReport::class, ['limit' => 2]);
        $contracts = toolAnswer($this->admin, ContractsSearch::class, ['limit' => 1]);
        $cheques = toolAnswer($this->admin, ChequesList::class, ['limit' => 3]);
        $invoices = toolAnswer($this->admin, InvoicesList::class, ['limit' => 3]);

        expect($owed['listedOwe'])->toEqualWithDelta(collect($owed['mostOwed'])->sum('owes'), 0.01)->toBeLessThan($owed['totals']['total'])
            ->and($contracts['listedMonthlyRent'])->toEqualWithDelta($contracts['contracts'][0]['monthlyRent'], 0.01)->toBeLessThan($contracts['totalMonthlyRent'])
            ->and(array_sum($cheques['listedAmount']))->toEqualWithDelta(collect($cheques['cheques'])->sum('amount'), 0.01)
            ->and($invoices['listedUnpaid'])->toEqualWithDelta(collect($invoices['invoices'])->sum('left'), 0.01);
    });

    test('never shows another company anything', function () {
        $stranger = User::factory()->create(['company_id' => Company::factory()->create()->id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);

        expect(toolAnswer($stranger, PropertiesSearch::class)['total'])->toBe(0)
            ->and(toolAnswer($stranger, ChequesList::class)['totals'])->toBe([])
            // Naming a company changes nothing: it is always the user's own.
            ->and(toolAnswer($stranger, IncomeReport::class, ['period' => 'all', 'company_id' => $this->company->id])['totals'])->toEqual(['in' => 0, 'out' => 0, 'profit' => 0]);

        $response = useTool($stranger, OccupancyReport::class, ['property' => PropertySeeder::AL_QUOZ]);
        expect($response->isError())->toBeTrue()
            ->and((string) $response->content())->not->toContain($this->company->properties()->first()->name);
    });

    test('keeps a camp boss to their camp and away from the company’s money', function () {
        $camp = $this->company->properties()->where('code', PropertySeeder::AL_QUOZ)->sole();
        $boss = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id]);
        $boss->properties()->sync([$camp->id]);

        expect(collect(toolAnswer($boss, PropertiesSearch::class)['properties'])->pluck('name')->all())->toBe([$camp->name])
            ->and(array_keys(toolAnswer($boss, OccupancyReport::class)['byProperty']))->toBe([$camp->name])
            ->and(collect(EstateCampServer::toolsFor($boss))->map(fn (CompanyTool $tool) => $tool::class))->not->toContain(IncomeReport::class);

        expect(useTool($boss, IncomeReport::class)->isError())->toBeTrue()
            ->and(AssistantToolCall::query()->latest('id')->value('outcome'))->toBe('refused');
    });

    test('keeps landlords’ cheques for super admins, as the cheques page does', function () {
        $officeAdmin = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::OFFICE_ADMIN)->id]);
        $landlordCheques = $this->company->cheques()->where('chequeable_type', (new HeadLease)->getMorphClass())->count();
        $count = fn (User $user): int => collect(toolAnswer($user, ChequesList::class)['totals'])->sum('count');

        expect($landlordCheques)->toBeGreaterThan(0)
            ->and($count($this->admin) - $count($officeAdmin))->toBe($landlordCheques);
    });

    test('finds the guide to a page in the user’s language', function () {
        expect(toolAnswer($this->admin, GuideSearch::class, ['search' => 'how do I add landlords'])['guides'][0]['title'])->toContain('andlord')
            ->and(toolAnswer($this->admin, GuideSearch::class, ['search' => 'العقارات', 'language' => 'ar'])['found'])->toBeGreaterThan(0);
    });
});

test('refuses someone whose account was switched off', function () {
    $user = User::factory()->create(['company_id' => Company::factory()->create()->id]);
    $user->forceFill(['is_active' => false])->save();

    expect(EstateCampServer::toolsFor($user))->toBe([])
        ->and(useTool($user, PropertiesSearch::class)->isError())->toBeTrue();
});

test('runs on the AI chosen in the settings, with the same tools', function (string $provider, string $host, string $model) {
    config(['ai.default' => $provider, "ai.providers.{$provider}.key" => 'test-key', 'assistant.backup_provider' => null]);
    Http::preventStrayRequests();
    Http::fake(['*' => Http::response(['error' => ['message' => 'stopped here']], 400)]);
    $user = User::factory()->create(['company_id' => Company::factory()->create()->id]);

    expect(fn () => EcScout::make(user: $user)->prompt('How many rooms are free?'))->toThrow(Exception::class);

    Http::assertSent(fn (HttpRequest $request) => str_contains($request->url(), $host)
        && str_contains($request->url().$request->body(), $model)
        && collect(EstateCampServer::toolsFor($user))->every(fn (CompanyTool $tool) => str_contains($request->body(), $tool->name())));
})->with([
    'Gemini' => ['gemini', 'generativelanguage.googleapis.com', 'gemini-flash-lite-latest'],
    'Claude' => ['anthropic', 'api.anthropic.com', 'claude-opus-5-5'],
    'GPT' => ['openai', 'api.openai.com', 'gpt-6.2-sol'],
]);

test('counts a company’s questions and stops at its limit', function () {
    $company = Company::factory()->create();
    $company->forceFill(['assistant_monthly_questions' => 2])->save();
    $user = User::factory()->create(['company_id' => $company->id]);
    EcScout::fake(['12 rooms are free.']);

    $question = AssistantQuestion::ask($user);
    $question->answered(EcScout::make(user: $user)->prompt('How many rooms are free?'));
    AssistantQuestion::ask($user)->failed();

    expect($question->fresh()->status)->toBe('answered')
        ->and(AssistantQuestion::left($company))->toBe(['count' => 1, 'per' => 'month']);

    AssistantQuestion::ask($user);

    expect(fn () => AssistantQuestion::ask($user))->toThrow(ValidationException::class);
});

test('stops a company at its daily limit until its own midnight', function () {
    config(['assistant.daily_questions' => 2]);
    $company = Company::factory()->create(['timezone' => 'Asia/Dubai']);
    [$user, $colleague] = User::factory()->count(2)->create(['company_id' => $company->id]);

    // 23:30 in Dubai, half an hour before the company's new day.
    $this->travelTo('2026-12-10 19:30:00');
    AssistantQuestion::ask($user);
    AssistantQuestion::ask($colleague);

    expect(AssistantQuestion::left($company))->toBe(['count' => 0, 'per' => 'day'])
        ->and(fn () => AssistantQuestion::ask($user))->toThrow(ValidationException::class, 'for today');

    $this->travelTo('2026-12-10 20:05:00');
    expect(AssistantQuestion::left($company))->toBe(['count' => 2, 'per' => 'day']);
});
