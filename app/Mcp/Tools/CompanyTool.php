<?php

namespace App\Mcp\Tools;

use App\Models\AssistantToolCall;
use App\Models\Company;
use App\Models\Property;
use App\Models\User;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\Server\Tool;
use Throwable;

/**
 * A tool of the MCP server, used by ECScout and by other AI apps. Every one
 * works for the signed-in user alone: the company is always theirs, never
 * something the AI can name, the tool is there only for those who may open
 * the page it reads, and an area manager or camp boss sees their camps only
 * (see LimitedToCamps). Each use is noted in the activity log.
 */
abstract class CompanyTool extends Tool
{
    /**
     * The most records one answer lists.
     */
    protected const MAX_ROWS = 50;

    /**
     * The permissions that open the tool, any one of them enough. None
     * means everyone who can sign in.
     *
     * @var list<string>
     */
    protected array $permissions = [];

    /**
     * What the tool answers for `$user` of `$company`.
     *
     * @return array<string, mixed>
     *
     * @throws ValidationException When what was asked for makes no sense or does not exist.
     */
    abstract protected function answer(Company $company, User $user, Request $request): array;

    /**
     * Whether `$user` may use the tool now: their sign-in has not ended,
     * they are in a company and may open the page the tool reads.
     */
    public function isFor(?User $user): bool
    {
        if ($user?->company_id === null || $user->is_active === false || $user->staffMember?->signInHasEnded()) {
            return false;
        }

        return $this->permissions === []
            || collect($this->permissions)->contains(fn (string $permission) => $user->hasPermission($permission));
    }

    /**
     * Leave the tool out of the list of those who may not use it.
     */
    public function shouldRegister(Request $request): bool
    {
        return $this->isFor($request->user());
    }

    final public function handle(Request $request): Response
    {
        $user = $request->user();

        if (! $user instanceof User || ! $this->isFor($user)) {
            if ($user?->company_id !== null) {
                $this->note($user, $request, 'refused', 0);
            }

            return Response::error('This user may not see that.');
        }

        $startedAt = microtime(true);

        try {
            $answer = $this->answer(Company::findOrFail($user->company_id), $user, $request);
            $outcome = 'answered';
            $response = Response::json($answer);
        } catch (ValidationException|AuthorizationException $exception) {
            $outcome = 'refused';
            $response = Response::error($exception->getMessage());
        } catch (Throwable $exception) {
            report($exception);

            $outcome = 'failed';
            $response = Response::error('These records could not be read just now.');
        }

        $this->note($user, $request, $outcome, (int) round((microtime(true) - $startedAt) * 1000));

        return $response;
    }

    /**
     * The property called `$name` (or with that code), or null when none was
     * asked for. One that is not there, or not the user's to see, is refused
     * with the names that are.
     *
     * @throws ValidationException
     */
    protected function property(Company $company, mixed $name): ?Property
    {
        $name = is_string($name) ? trim($name) : '';

        if ($name === '') {
            return null;
        }

        $properties = $company->properties()->orderBy('name')->get();
        $isSame = fn (string $text) => Str::lower($text) === Str::lower($name);
        $named = $properties->filter(fn (Property $property) => $isSame($property->name) || $isSame((string) $property->code));
        $matches = $named->isNotEmpty() ? $named : $properties->filter(fn (Property $property) => Str::contains($property->name, $name, ignoreCase: true));

        if ($matches->count() === 1) {
            return $matches->first();
        }

        throw ValidationException::withMessages(['property' => $matches->isEmpty()
            ? "There is no property called \"{$name}\". The properties are: {$properties->pluck('name')->join(', ')}."
            : "Several properties match \"{$name}\": {$matches->pluck('name')->join(', ')}. Ask which one."]);
    }

    /**
     * How many records to list: what was asked for, within MAX_ROWS.
     */
    protected function limit(Request $request, int $default = 20): int
    {
        return max(1, min(self::MAX_ROWS, $request->integer('limit', $default) ?: $default));
    }

    /**
     * The text searched for, at most 100 characters of it.
     */
    protected function search(Request $request): string
    {
        return Str::limit(trim((string) $request->string('search')), 100, '');
    }

    /**
     * Keep the rows with `$search` in any of `$columns`, ignoring case; all
     * of them when nothing was searched for.
     *
     * @param  Builder<*>  $query
     * @param  list<string>  $columns
     */
    protected function whereHolds(Builder $query, array $columns, string $search): void
    {
        foreach ($search === '' ? [] : $columns as $column) {
            $query->orWhereLike($column, "%{$search}%");
        }
    }

    private function note(User $user, Request $request, string $outcome, int $milliseconds): void
    {
        AssistantToolCall::create([
            'company_id' => $user->company_id,
            'user_id' => $user->id,
            'tool' => $this->name(),
            'arguments' => collect($request->all())->map(fn (mixed $value) => is_string($value) ? Str::limit($value, 200) : $value)->all(),
            'outcome' => $outcome,
            'duration_ms' => $milliseconds,
        ]);
    }
}
