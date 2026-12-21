<?php

namespace App\Models\Concerns;

use App\Models\ContractLine;
use App\Models\RoomRental;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A room, shop or apartment that client contracts rent out through their
 * lines, and that short-term rentals hold whole. A line is live while its
 * contract is a draft or active and it has not ended; a rental until it is
 * ended.
 */
trait RentedUnderContracts
{
    /**
     * @return HasMany<ContractLine, $this>
     */
    public function contractLines(): HasMany
    {
        return $this->hasMany(ContractLine::class);
    }

    /**
     * Short-term rentals that hold the unit, ended ones included.
     *
     * @return BelongsToMany<RoomRental, $this>
     */
    public function roomRentals(): BelongsToMany
    {
        return $this->belongsToMany(RoomRental::class, "room_rental_{$this->getTable()}");
    }

    /**
     * Whether a running agreement holds the unit today: an active contract
     * line covering today, or a live short-term rental that has started.
     */
    public function isHeld(): bool
    {
        return $this->contractLines()
            ->whereDate('start_date', '<=', today())
            ->whereDate('end_date', '>=', today())
            ->whereHas('contract', fn (Builder $contracts) => $contracts->where('status', 'active'))
            ->exists()
            || $this->roomRentals()->active()->whereDate('room_rentals.start_date', '<=', today())->exists();
    }

    /**
     * Whether any live agreement is on the unit, running or still to start.
     */
    public function isBooked(): bool
    {
        return $this->contractLines()
            ->whereDate('end_date', '>=', today())
            ->whereHas('contract', fn (Builder $contracts) => $contracts->whereIn('status', ['draft', 'active']))
            ->exists()
            || $this->roomRentals()->active()->exists();
    }

    /**
     * Units held under a live contract of one of the given clients.
     *
     * @param  Builder<static>  $query
     * @param  list<int|string>  $clientIds
     */
    public function scopeHeldByClients(Builder $query, array $clientIds): void
    {
        $query->whereHas('contractLines', fn (Builder $lines) => $lines
            ->whereDate('end_date', '>=', today())
            ->whereHas('contract', fn (Builder $contracts) => $contracts
                ->whereIn('status', ['draft', 'active'])
                ->whereIn('client_id', $clientIds)));
    }
}
