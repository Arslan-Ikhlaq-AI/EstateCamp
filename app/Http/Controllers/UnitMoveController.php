<?php

namespace App\Http\Controllers;

use App\Http\Requests\UnitMoveRequest;
use App\Models\Apartment;
use App\Models\Contract;
use App\Models\Property;
use App\Models\Room;
use App\Models\RoomRental;
use App\Models\Shop;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\DB;

/**
 * Moves from the room allocation page: a contract's client or a
 * short-term renter changes to another empty unit of the same property,
 * or swaps units with whoever holds the other one.
 */
class UnitMoveController extends Controller
{
    /**
     * Move the holder into the other unit, or on a swap trade units with
     * its holder, both at once, and go back to the page.
     */
    public function store(UnitMoveRequest $request, Property $property): RedirectResponse
    {
        $holder = $request->holder();
        $other = $request->otherHolder();
        $from = $request->unit();
        $to = $request->target();

        DB::transaction(function () use ($holder, $other, $from, $to): void {
            $this->moveHolder($holder, $from, $to);

            if ($other !== null) {
                $this->moveHolder($other, $to, $from);
            }
        });

        $label = $request->unitLabel();
        $fromNumber = $request->number($from);
        $toNumber = $request->number($to);

        if ($other !== null) {
            return back()->with('success', UnitMoveRequest::name($holder)." is now in {$label} {$toNumber} and ".UnitMoveRequest::name($other)." in {$label} {$fromNumber}.");
        }

        return back()->with('success', UnitMoveRequest::name($holder)." moved from {$label} {$fromNumber} to {$label} {$toNumber}.");
    }

    private function moveHolder(Contract|RoomRental $holder, Room|Shop|Apartment $from, Room|Shop|Apartment $to): void
    {
        if ($holder instanceof Contract) {
            $holder->moveUnit($from, $to);

            return;
        }

        $holder->moveRoom($from, $to);
    }
}
