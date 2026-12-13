<?php

use App\Models\Commission;
use App\Models\Contract;
use App\Models\Deposit;
use App\Models\HeadLease;
use App\Models\Property;
use App\Models\PropertyIncome;
use App\Models\Room;
use App\Models\RoomRental;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('leasing:refresh', function () {
    $ended = 0;

    Contract::query()
        ->where('status', 'active')
        ->whereDate('end_date', '<', today())
        ->each(function (Contract $contract) use (&$ended) {
            $contract->markEnded();
            $ended++;
        });

    // A lease runs until the company hands the property back, after any free months at its end.
    $expired = HeadLease::query()
        ->where('status', 'active')
        ->whereDate('possession_end_date', '<', today())
        ->update(['status' => 'expired']);

    // A property whose head lease has ended with no renewal is no longer in use.
    $propertiesChanged = Property::syncStatusWithLeases();

    // Lines that start or finish today change what their apartments and shops show.
    Contract::query()->where('status', 'active')->each(fn (Contract $contract) => $contract->syncUnitStatuses());

    // So do short-term rentals and stays that start or finish today for rooms.
    Room::query()->each(fn (Room $room) => $room->recalculateOccupancy());

    $this->info("{$ended} contract(s) ended, {$expired} head lease(s) expired and {$propertiesChanged} property status(es) changed.");
})->purpose('End contracts and expire head leases whose term has passed, make properties whose lease ended inactive, then refresh apartment, shop and room occupancy');

Schedule::command('leasing:refresh')->dailyAt('00:15');

Artisan::command('invoices:issue {--all : Also go over ended rentals, property income, commissions and deposits, such as after an upgrade}', function () {
    $rentals = 0;

    RoomRental::query()
        ->when(! $this->option('all'), fn ($query) => $query->where('status', 'active'))
        ->each(function (RoomRental $rental) use (&$rentals) {
            $rental->syncInvoices();
            $rentals++;
        });

    if ($this->option('all')) {
        foreach ([PropertyIncome::class, Commission::class, Deposit::class] as $model) {
            $model::query()->each(fn ($record) => $record->syncInvoice());
        }
    }

    $this->info("Invoices are up to date for {$rentals} short-term rental(s)".($this->option('all') ? ', property income, commissions and deposits.' : '.'));
})->purpose('Invoice each month of rent begun on the short-term rentals, and with --all every property income, commission and deposit not yet invoiced');

Schedule::command('invoices:issue')->dailyAt('00:20');
