<?php

namespace App\Http\Controllers;

use App\Http\Middleware\ActAsChosenCompany;
use App\Http\Middleware\AllowAssistantKey;
use App\Models\Company;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * The keys other AI apps read the company's records with, at /mcp. A key
 * works as the super admin who made it, only reads, and stops after a year
 * or as soon as it is deleted. The key itself is shown once and not kept.
 */
class AssistantKeyController extends Controller
{
    /**
     * Whether the user may make and delete keys: a super admin, in their
     * own company. A key belongs to its maker's company, so the parent
     * super admin working inside another one may not make it there.
     */
    public static function mayManage(Request $request): bool
    {
        return $request->user()->hasFullAccess() && ! $request->session()->has(ActAsChosenCompany::SESSION_KEY);
    }

    public function store(Request $request): JsonResponse
    {
        abort_unless(self::mayManage($request), 403);

        $name = $request->validate(['name' => ['required', 'string', 'max:60']], ['name.required' => 'Name the app the key is for.'])['name'];
        $key = $request->user()->createToken($name, [AllowAssistantKey::ABILITY], now()->addDays(config('assistant.key_days')));

        return response()->json(['key' => $key->plainTextToken, 'keys' => self::keysOf($this->currentCompany($request))]);
    }

    public function destroy(Request $request, int $key): JsonResponse
    {
        abort_unless(self::mayManage($request), 403);

        $company = $this->currentCompany($request);
        self::query($company)->findOrFail($key)->delete();

        return response()->json(['keys' => self::keysOf($company)]);
    }

    /**
     * The company's keys, the newest first.
     *
     * @return Collection<int, array<string, mixed>>
     */
    public static function keysOf(Company $company): Collection
    {
        return self::query($company)->with('tokenable:id,name')->latest('id')->get()->map(fn (PersonalAccessToken $key) => [
            'id' => $key->id,
            'name' => $key->name,
            'madeBy' => $key->tokenable?->name,
            'lastUsedAt' => $key->last_used_at?->toIso8601String(),
            'expiresAt' => $key->expires_at?->toIso8601String(),
            'hasExpired' => (bool) $key->expires_at?->isPast(),
        ]);
    }

    /**
     * @return Builder<PersonalAccessToken>
     */
    private static function query(Company $company): Builder
    {
        return PersonalAccessToken::query()->whereHasMorph('tokenable', User::class, fn (Builder $users) => $users->where('company_id', $company->id));
    }
}
