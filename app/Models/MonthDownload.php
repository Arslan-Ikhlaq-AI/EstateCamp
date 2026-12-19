<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * A user having downloaded all of a company's records of one month
 * (`month`, as `2026-12`), so the dashboard stops offering it to them.
 */
#[Fillable(['company_id', 'user_id', 'month'])]
class MonthDownload extends Model
{
    /**
     * How many days into a new month the one before is still offered.
     */
    public const OFFER_DAYS = 7;

    /**
     * The month the dashboard should offer `$user` to download now: this
     * one on its last day, or the one before in the first days of a new
     * one, until they have downloaded it. Days are the company's own.
     */
    public static function monthToOffer(Company $company, User $user): ?string
    {
        $today = $company->localNow();

        $month = match (true) {
            $today->isLastOfMonth() => $today->format('Y-m'),
            $today->day <= self::OFFER_DAYS => $today->subMonthNoOverflow()->format('Y-m'),
            default => null,
        };

        if ($month === null) {
            return null;
        }

        $isDownloaded = self::query()
            ->where('company_id', $company->id)
            ->where('user_id', $user->id)
            ->where('month', $month)
            ->exists();

        return $isDownloaded ? null : $month;
    }
}
