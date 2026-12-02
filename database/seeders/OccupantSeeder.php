<?php

namespace Database\Seeders;

use App\Models\Company;
use App\Models\Contract;
use App\Models\RoomRental;
use Illuminate\Database\Seeder;

/**
 * The people actually living in the demo camps, added by name to the client
 * contracts and the short-term rental they live under. A few places on each
 * are left unnamed, so the Occupants page has names still to collect, and
 * one worker who went home stays on file under no contract.
 *
 * Nobody is added past an agreement's number of people. Safe to re-run:
 * occupants are matched on their passport. Requires ContractSeeder and
 * RoomRentalSeeder.
 */
class OccupantSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $company = CompanySeeder::demoCompany();

        foreach ($this->crews() as $number => $crew) {
            $agreement = str_starts_with($number, 'CTR-')
                ? $company->contracts()->where('contract_number', $number)->first()
                : $company->roomRentals()->whereHas('client', fn ($query) => $query->where('name', RoomRentalSeeder::TENANT))->active()->first();

            if ($agreement !== null) {
                $this->addCrew($company, $agreement, $crew);
            }
        }

        $company->occupants()->updateOrCreate(
            ['id_number' => 'NP3391047'],
            [
                'full_name' => 'Santosh Rai',
                'id_type' => 'passport',
                'nationality' => 'Nepali',
                'phone' => '+971 52 300 1108',
                'employee_number' => 'GB-1008',
                'notes' => 'Finished his contract with Gulf Builders and flew home in June. Kept on file in case he comes back.',
            ],
        );
    }

    /**
     * Each person in the crew, added to the agreement while it has room.
     *
     * @param  array{employer: string, first: int, people: list<array{0: string, 1: string, 2: string}>}  $crew
     */
    private function addCrew(Company $company, Contract|RoomRental $agreement, array $crew): void
    {
        foreach ($crew['people'] as $index => [$name, $nationality, $passport]) {
            $occupant = $company->occupants()->firstOrNew(['id_number' => $passport]);
            $isOnIt = $agreement instanceof Contract ? $occupant->contract_id === $agreement->id : $occupant->room_rental_id === $agreement->id;

            if (! $isOnIt && $agreement->occupants()->count() >= $agreement->people_count) {
                continue;
            }

            $occupant->fill([
                'full_name' => $name,
                'id_type' => 'passport',
                'nationality' => $nationality,
                'phone' => sprintf('+971 52 %03d %04d', $crew['first'] % 1000, 1000 + $index),
                'employee_number' => sprintf('%s-%d', $crew['employer'], $crew['first'] + $index),
            ])->forceFill([
                'company_id' => $company->id,
                'contract_id' => $agreement instanceof Contract ? $agreement->id : null,
                'room_rental_id' => $agreement instanceof RoomRental ? $agreement->id : null,
            ])->save();
        }
    }

    /**
     * The people under each agreement, by contract number ("rental" for the
     * running short-term rental): name, nationality and passport number.
     *
     * @return array<string, array{employer: string, first: int, people: list<array{0: string, 1: string, 2: string}>}>
     */
    private function crews(): array
    {
        return [
            'CTR-2026-0001' => ['employer' => 'GB', 'first' => 1001, 'people' => [
                ['Mohammed Rafiq', 'Bangladeshi', 'BD4410271'],
                ['Suresh Kumar', 'Indian', 'N2873301'],
                ['Arjun Thapa', 'Nepali', 'NP1093382'],
                ['Imran Ali', 'Pakistani', 'PK7739104'],
                ['Rajesh Pillai', 'Indian', 'N3190287'],
                ['Bikash Gurung', 'Nepali', 'NP2284510'],
                ['Abdul Karim', 'Bangladeshi', 'BD5520916'],
                ['Faisal Mahmood', 'Pakistani', 'PK8840215'],
                ['Vinod Nair', 'Indian', 'N4402918'],
                ['Rohan Shrestha', 'Nepali', 'NP4410983'],
                ['Jahangir Alam', 'Bangladeshi', 'BD6631027'],
                ['Manoj Yadav', 'Indian', 'N5513029'],
                ['Tariq Hussain', 'Pakistani', 'PK9951326'],
                ['Dipak Tamang', 'Nepali', 'NP5521094'],
            ]],
            'CTR-2026-0002' => ['employer' => 'AN', 'first' => 2001, 'people' => [
                ['Joseph Varghese', 'Indian', 'N6624130'],
                ['Anil Joshi', 'Indian', 'N7735241'],
                ['Ramon Cruz', 'Filipino', 'P2846352A'],
                ['Nadeem Akhtar', 'Pakistani', 'PK1062437'],
                ['Sunil Perera', 'Sri Lankan', 'SL8473021'],
            ]],
            'CTR-2026-0003' => ['employer' => 'DL', 'first' => 3001, 'people' => [
                ['Grace Mendoza', 'Filipino', 'P4068574C'],
                ['Priya Nair', 'Indian', 'N8846352'],
                ['Kevin Fernandes', 'Indian', 'N9957463'],
            ]],
            'rental' => ['employer' => 'BP', 'first' => 4001, 'people' => [
                ['Karim Haddad', 'Lebanese', 'LR2290417'],
            ]],
        ];
    }
}
