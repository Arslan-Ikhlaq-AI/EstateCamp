<?php

namespace App\Providers;

use App\Models\Commission;
use App\Models\Contract;
use App\Models\Deposit;
use App\Models\ExtraIncome;
use App\Models\HeadLease;
use App\Models\MaintenanceContract;
use App\Models\PropertyIncome;
use App\Models\RoomRental;
use App\Models\User;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Vite;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // Short, stable names for the agreements cheques belong to, so stored rows do not depend on class names.
        Relation::morphMap([
            'commission' => Commission::class,
            'contract' => Contract::class,
            'deposit' => Deposit::class,
            'extra_income' => ExtraIncome::class,
            'head_lease' => HeadLease::class,
            'maintenance_contract' => MaintenanceContract::class,
            'property_income' => PropertyIncome::class,
            'room_rental' => RoomRental::class,
        ]);

        Vite::prefetch(concurrency: 3);

        // Signing up checks each field as it is filled in, but a company (and its emails) can be created only a few times an hour.
        // Each is counted under its own key, or filling in the form would use up the launches.
        RateLimiter::for('onboarding', fn (Request $request) => $request->isAttemptingPrecognition()
            ? Limit::perMinute(120)->by("check:{$request->ip()}")
            : Limit::perHour(10)->by("launch:{$request->ip()}"));

        // A code can be sent again after a minute; a send that failed does not count. Nobody's inbox can be flooded.
        RateLimiter::for('onboarding-email-code', function (Request $request): array {
            $email = Str::lower(trim((string) $request->string('email')));
            $wasSent = fn (Response $response): bool => $response->isSuccessful();

            return [
                Limit::perMinute(1)->by("wait:{$request->session()->token()}:{$email}")->after($wasSent),
                Limit::perHour(6)->by("email:{$email}")->after($wasSent),
                Limit::perHour(20)->by("ip:{$request->ip()}"),
            ];
        });

        // Every permission in config/permissions.php is an ability of its own, so `can('rooms.create')` works anywhere.
        Gate::before(fn (User $user, string $ability): ?bool => in_array($ability, User::allPermissions(), true) ? $user->hasPermission($ability) : null);

        // The platform's own pages, which see every company.
        Gate::define('view-admin-dashboard', fn (User $user): bool => (bool) $user->is_admin);
        // Adding to the configuration lists: platform admins, and a company's super admins for their company.
        Gate::define('manage-configuration', fn (User $user): bool => $user->hasFullAccess());
        // Taking an approved or bounced cheque back to pending: super admins.
        Gate::define('put-cheques-straight', fn (User $user): bool => $user->hasFullAccess());

        // Whether a staff member's sign-in reaches beyond the staff pages; only such a sign-in may open them to another.
        Gate::define('use-app', fn (User $user): bool => $user->canUseApp());

        // The company's team chat, for its own people only.
        Gate::define('use-chat', fn (User $user): bool => $user->canChat());
    }
}
