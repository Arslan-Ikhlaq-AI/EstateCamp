<?php

namespace App\Models\Concerns;

use App\Models\Company;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Auth;

/**
 * An entry of a configuration list: built in and shared by every company
 * (no `company_id`), or added by one company for itself. While someone of a
 * company is signed in, queries see the shared entries and their company's
 * own, so another company's entry is not found; the console, the queue and
 * platform admins without a company see them all.
 */
trait AddedByCompany
{
    public static function bootAddedByCompany(): void
    {
        static::addGlobalScope('company', function (Builder $query): void {
            $companyId = Auth::user()?->company_id;

            if ($companyId !== null) {
                $column = $query->qualifyColumn('company_id');
                $query->where(fn (Builder $entries) => $entries->whereNull($column)->orWhere($column, $companyId));
            }
        });
    }

    /**
     * The company that added the entry; none for a built-in one.
     *
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * Whether `$user` may change or delete the entry: a platform admin any
     * entry, a company's super admin only the entries their company added.
     */
    public function isEditableBy(User $user): bool
    {
        return (bool) $user->is_admin || ($this->company_id !== null && $this->company_id === $user->company_id && $user->hasFullAccess());
    }
}
