<?php

namespace App\Models\Concerns;

/**
 * An agreement that rents several units for one monthly rent: the rent is
 * divided equally between them, so each room, shop or apartment can show
 * what it is let at.
 */
trait SharesRentEvenly
{
    /**
     * The monthly rent divided equally into `$units` shares, rounded to the
     * fils. The last share takes what rounding leaves, so they add up to
     * the rent: 500 between three rooms is 166.67, 166.67 and 166.66.
     *
     * @return list<float>
     */
    public static function evenShares(float $monthlyRent, int $units): array
    {
        if ($units < 1) {
            return [];
        }

        $share = round($monthlyRent / $units, 2);
        $shares = array_fill(0, $units - 1, $share);
        $shares[] = round($monthlyRent - $share * ($units - 1), 2);

        return $shares;
    }
}
