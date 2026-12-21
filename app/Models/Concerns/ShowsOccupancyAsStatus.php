<?php

namespace App\Models\Concerns;

/**
 * An apartment or shop, whose `status` says whether it is let. Agreements
 * keep it in step; a unit under maintenance or inactive is left alone.
 */
trait ShowsOccupancyAsStatus
{
    /**
     * Set the status from the agreements on the unit: occupied while one
     * running today holds it, reserved for a draft or one that starts
     * later, otherwise vacant. Agreements call this; a unit marked let by
     * hand keeps its status until one of its agreements changes.
     */
    public function recalculateOccupancy(): void
    {
        if (! in_array($this->status, ['vacant', 'occupied', 'reserved'], true)) {
            return;
        }

        $this->update(['status' => match (true) {
            $this->isHeld() => 'occupied',
            $this->isBooked() => 'reserved',
            default => 'vacant',
        }]);
    }
}
