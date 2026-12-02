<?php

namespace Database\Seeders;

use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

/**
 * The demo company's leasing: landlords and head leases, clients and their
 * contracts and how many people live under them, the invoices and payments, the cheques
 * behind them, rooms rented short-term without a contract, and the occupants
 * living under them by name.
 * Requires PortfolioSeeder.
 */
class LeasingSeeder extends Seeder
{
    use WithoutModelEvents;

    /**
     * Run the database seeds. The order matters: each seeder needs the
     * records created by the ones before it.
     */
    public function run(): void
    {
        $this->call([
            LandlordSeeder::class,
            HeadLeaseSeeder::class,
            ClientSeeder::class,
            ContractSeeder::class,
            InvoiceSeeder::class,
            PaymentSeeder::class,
            ChequeSeeder::class,
            RoomRentalSeeder::class,
            OccupantSeeder::class,
            ExtraPaymentSeeder::class,
        ]);
    }
}
