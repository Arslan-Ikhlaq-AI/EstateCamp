<?php

namespace App\Models;

use App\Models\Concerns\LimitedToCamps;
use Database\Factories\OccupantFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * A person who actually lives in the camp. They live under one contract
 * (a company's) or one short-term rental (`contract_id` or
 * `room_rental_id`, never both), or under neither once taken off. An
 * agreement takes no more occupants than the number of people it is for.
 * Nobody checks in: being on a running agreement is living there.
 */
#[Fillable([
    'full_name',
    'phone',
    'id_type',
    'id_number',
    'nationality',
    'employee_number',
    'notes',
])]
class Occupant extends Model
{
    /** @use HasFactory<OccupantFactory> */
    use HasFactory, LimitedToCamps;

    public const ID_TYPES = ['emirates_id', 'passport'];

    /**
     * The agreements of a company occupants can be put on: active contracts
     * that have not ended (`$kind` "contract"), or running short-term
     * rentals ("rental").
     *
     * @return Builder<Contract>|Builder<RoomRental>
     */
    public static function placeableAgreements(int $companyId, string $kind): Builder
    {
        return $kind === 'rental'
            ? RoomRental::query()->where('company_id', $companyId)->active()
            : Contract::query()->where('company_id', $companyId)->where('status', 'active')->whereDate('end_date', '>=', today());
    }

    /**
     * Lock `$agreement` and refuse adding `$adding` more occupants to it
     * than its number of people leaves room for. `$except` is an occupant
     * already counted who is only moving onto it.
     *
     * @throws ValidationException When there is no room, on `$field`.
     */
    public static function ensureRoomOn(Contract|RoomRental $agreement, int $adding, string $field = 'agreement', ?self $except = null): void
    {
        $agreement->newQuery()->whereKey($agreement->getKey())->lockForUpdate()->first();
        $placed = $agreement->occupants()->when($except, fn (Builder $query) => $query->whereKeyNot($except->getKey()))->count();
        $left = max(0, $agreement->people_count - $placed);

        if ($adding > $left) {
            $number = $agreement->getAttribute($agreement::NUMBER_COLUMN);
            $message = $left === 0
                ? "{$number} is full: {$placed} of {$agreement->people_count} people are on it. Raise its number of people first, or choose another."
                : "{$number} has room for {$left} more ".($left === 1 ? 'person' : 'people')." ({$placed} of {$agreement->people_count} are on it).";

            throw ValidationException::withMessages([$field => $message]);
        }
    }

    /**
     * Put the occupant on a contract or short-term rental, in place of any
     * they were on, or take them off (`null`).
     *
     * @throws ValidationException When the agreement already has all its people.
     */
    public function placeOn(Contract|RoomRental|null $agreement): void
    {
        DB::transaction(function () use ($agreement) {
            if ($agreement !== null) {
                self::ensureRoomOn($agreement, 1, except: $this);
            }

            $this->forceFill([
                'contract_id' => $agreement instanceof Contract ? $agreement->getKey() : null,
                'room_rental_id' => $agreement instanceof RoomRental ? $agreement->getKey() : null,
            ])->save();
        });
    }

    /**
     * The contract or short-term rental the occupant lives under, if any.
     */
    public function agreement(): Contract|RoomRental|null
    {
        return $this->contract ?? $this->roomRental;
    }

    /**
     * The agreement as the forms and filters name it: "contract:{id}" or "rental:{id}".
     */
    public function agreementValue(): ?string
    {
        return match (true) {
            $this->contract_id !== null => "contract:{$this->contract_id}",
            $this->room_rental_id !== null => "rental:{$this->room_rental_id}",
            default => null,
        };
    }

    /**
     * Whether the occupant lives under an agreement that is running today.
     */
    public function isLivingHere(): bool
    {
        if ($this->contract) {
            return $this->contract->status === 'active' && $this->contract->start_date->lte(today()) && $this->contract->end_date->gte(today());
        }

        return $this->roomRental !== null && $this->roomRental->isActive() && $this->roomRental->start_date->lte(today());
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * @return BelongsTo<Contract, $this>
     */
    public function contract(): BelongsTo
    {
        return $this->belongsTo(Contract::class);
    }

    /**
     * @return BelongsTo<RoomRental, $this>
     */
    public function roomRental(): BelongsTo
    {
        return $this->belongsTo(RoomRental::class);
    }

    /**
     * Occupants living under an agreement at the camps, and those taken off
     * every agreement, so they can be put on one again.
     *
     * @param  Builder<static>  $query
     * @param  list<int>  $propertyIds
     */
    public function limitToCamps(Builder $query, array $propertyIds): void
    {
        $query->where(fn (Builder $occupants) => $occupants
            ->whereHas('contract')
            ->orWhereHas('roomRental')
            ->orWhere(fn (Builder $unplaced) => $unplaced->whereNull('contract_id')->whereNull('room_rental_id')));
    }

    /**
     * An occupant belongs to the camps their agreement is at; one on none belongs anywhere.
     *
     * @param  list<int>  $propertyIds
     */
    public function isAtCamps(array $propertyIds): bool
    {
        if ($this->contract_id !== null) {
            return ContractLine::query()
                ->where('contract_id', $this->contract_id)
                ->whereIn('property_id', $propertyIds)
                ->exists();
        }

        if ($this->room_rental_id !== null) {
            return RoomRental::query()->withoutGlobalScope('camps')
                ->whereKey($this->room_rental_id)
                ->whereIn('property_id', $propertyIds)
                ->exists();
        }

        return true;
    }
}
