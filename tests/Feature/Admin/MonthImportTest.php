<?php

use App\Models\Cheque;
use App\Models\Client;
use App\Models\Company;
use App\Models\Contract;
use App\Models\ContractLine;
use App\Models\MonthImport;
use App\Models\OtherPayment;
use App\Models\Payment;
use App\Models\Property;
use App\Models\Room;
use App\Models\User;
use App\Models\UserRole;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 12, 20)->setTime(10, 0));
    Storage::fake('local');
    Storage::fake('public');

    $this->admin = User::factory()->admin()->create();
    $this->company = Company::factory()->create(['name' => 'Horizon', 'timezone' => 'Asia/Dubai']);
    $this->user = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);
    $this->property = Property::factory()->create(['company_id' => $this->company->id, 'name' => 'Al Quoz Camp']);
    $this->room = Room::factory()->create(['company_id' => $this->company->id, 'property_id' => $this->property->id, 'room_number' => '101']);
    $client = Client::factory()->create(['company_id' => $this->company->id, 'name' => 'Gulf Builders']);
    $this->contract = Contract::factory()->create(['company_id' => $this->company->id, 'client_id' => $client->id, 'contract_number' => 'CTR-2026-0001', 'status' => 'active', 'start_date' => '2026-10-01', 'end_date' => '2027-09-30']);
    ContractLine::factory()->create(['company_id' => $this->company->id, 'contract_id' => $this->contract->id, 'property_id' => $this->property->id, 'unit_type' => 'room', 'room_id' => $this->room->id, 'apartment_id' => null, 'shop_id' => null, 'start_date' => '2026-10-01', 'end_date' => '2027-09-30', 'monthly_rate' => 1500]);
    $this->contract->invoiceThrough(now());
    $payment = new Payment(['received_on' => '2026-12-03', 'amount' => 1500, 'method' => 'cash', 'status' => 'cleared']);
    $payment->forceFill(['company_id' => $this->company->id, 'client_id' => $client->id, 'contract_id' => $this->contract->id, 'payment_number' => 'RCPT-2026-0001'])->save();
    $payment->allocate([$this->contract->invoices()->orderBy('period_start')->value('id') => 1500]);
    $this->cheque = Cheque::factory()->forAgreement($this->contract)->create(['cheque_number' => '000777', 'cheque_date' => '2027-03-01']);
    $this->expense = OtherPayment::factory()->create(['company_id' => $this->company->id, 'property_id' => $this->property->id, 'title' => 'New pump', 'amount' => 300, 'status' => 'paid', 'method' => 'cash', 'payment_date' => '2026-12-05', 'created_by' => $this->user->id]);
    $this->expense->storeReceipt(UploadedFile::fake()->image('receipt.jpg'));
});

/**
 * Download December as `$user` and give back the zip's contents.
 */
function downloadedMonth(User $user): string
{
    $path = test()->actingAs($user)->get(route('month-download', '2026-12'))->assertOk()->baseResponse->getFile()->getPathname();
    $zip = file_get_contents($path);
    unlink($path);

    return $zip;
}

/**
 * Send a zip to a company in parts, as the page does, and give back its upload's name.
 */
function sendMonth(Company $company, string $zip): string
{
    $upload = (string) Str::uuid();

    foreach (str_split($zip, 20000) as $index => $part) {
        test()->postJson(route('admin.companies.import.parts', $company), ['upload' => $upload, 'offset' => $index * 20000, 'part' => UploadedFile::fake()->createWithContent('part', $part)])->assertOk();
    }

    return $upload;
}

/**
 * @param  array<string, mixed>  $options
 */
function importMonth(Company $company, string $zip, array $options = []): TestResponse
{
    return test()->postJson(route('admin.companies.import.store', $company), ['upload' => sendMonth($company, $zip), ...$options]);
}

function loseRecords(): void
{
    foreach (['payment_allocations', 'payments', 'invoices', 'contract_lines', 'cheques', 'other_payments', 'contracts', 'clients', 'rooms', 'properties'] as $table) {
        DB::table($table)->delete();
    }
}

test('puts a lost month back with its photos, after a check that changes nothing', function () {
    $zip = downloadedMonth($this->user);
    $receipt = Storage::disk('local')->get($this->expense->receipt_path);
    loseRecords();
    Storage::disk('local')->delete($this->expense->receipt_path);
    $this->actingAs($this->admin);

    $upload = sendMonth($this->company, $zip);
    $this->postJson(route('admin.companies.import.check', $this->company), ['upload' => $upload])->assertOk()
        ->assertJson(['month' => '2026-12', 'isOtherCompany' => false, 'problemCount' => 0, 'files' => 1, 'groups' => ['contracts' => ['added' => 1], 'units' => ['added' => 1]]]);
    expect(Property::count())->toBe(0);

    $this->postJson(route('admin.companies.import.store', $this->company), ['upload' => $upload])->assertOk();

    $contract = Contract::sole();
    $expense = OtherPayment::sole();
    expect($contract)->contract_number->toBe('CTR-2026-0001')->client->name->toBe('Gulf Builders')
        ->and($contract->lines()->sole()->room->room_number)->toBe('101')
        // Not of December, but of a contract running in it.
        ->and($contract->cheques()->sole()->cheque_number)->toBe('000777')
        ->and($contract->invoices()->orderBy('period_start')->first()->allocations()->sole())->amount->toEqual(1500)->client_id->toBe($contract->client_id)
        ->and($expense)->title->toBe('New pump')->created_by->toBe($this->user->id)->property_id->toBe(Property::sole()->id)
        ->and(Storage::disk('local')->get($expense->receipt_path))->toBe($receipt)
        ->and(Room::sole()->is_occupied)->toBeTrue()
        ->and(MonthImport::sole())->month->toBe('2026-12')->user_id->toBe($this->admin->id)
        ->and(Storage::disk('local')->files('month-imports'))->toBe([]);
});

test('keeps what is newer here, and brings back what was removed only when asked', function () {
    $zip = downloadedMonth($this->user);
    $this->travel(1)->hours();
    $this->property->update(['name' => 'Al Quoz Camp 2']);
    $this->room->delete();
    // Another cheque took the first one's place.
    $this->cheque->delete();
    Cheque::factory()->forAgreement($this->contract)->create(['cheque_number' => '000888', 'cheque_date' => '2027-03-01']);
    $this->actingAs($this->admin);

    importMonth($this->company, $zip)->assertOk()->assertJsonPath('groups.units.removed', 1)->assertJsonPath('problemCount', 0);
    expect(Property::sole()->name)->toBe('Al Quoz Camp 2')
        ->and(OtherPayment::count())->toBe(1)
        ->and(Cheque::sole()->cheque_number)->toBe('000888')
        ->and(Room::count())->toBe(0);

    importMonth($this->company, $zip, ['bring_back_removed' => true])->assertOk();
    expect(Room::sole()->id)->toBe($this->room->id);
});

test('follows a later copy of the month into a company signed up again', function () {
    $first = downloadedMonth($this->user);
    $this->travel(1)->hours();
    $this->room->update(['room_number' => '101A']);
    $this->cheque->update(['bank_name' => 'Emirates NBD']);
    $second = downloadedMonth($this->user);

    $new = Company::factory()->create(['name' => 'Horizon']);
    // A number already given to another contract there.
    Contract::factory()->create(['company_id' => $new->id, 'client_id' => Client::factory()->create(['company_id' => $new->id])->id, 'contract_number' => 'CTR-2026-0001']);
    $this->actingAs($this->admin);

    importMonth($new, $first)->assertOk()->assertJsonPath('renumbered.0', ['from' => 'CTR-2026-0001', 'to' => 'CTR-2026-0001-R']);
    importMonth($new, $second)->assertOk()->assertJsonPath('renumbered', []);
    // The older copy again undoes nothing.
    importMonth($new, $first)->assertOk();

    $rooms = DB::table('rooms')->where('company_id', $new->id)->get();
    expect($rooms)->toHaveCount(1)
        ->and($rooms[0]->room_number)->toBe('101A')
        ->and(DB::table('contracts')->where('company_id', $new->id)->orderBy('id')->pluck('contract_number')->all())->toBe(['CTR-2026-0001', 'CTR-2026-0001-R'])
        ->and(DB::table('cheques')->where('company_id', $new->id)->pluck('bank_name')->all())->toBe(['Emirates NBD'])
        // The company it came from is as it was.
        ->and(DB::table('rooms')->where('company_id', $this->company->id)->pluck('id')->all())->toBe([$this->room->id]);
});

test('takes nothing in the file on trust', function () {
    $other = OtherPayment::factory()->create();
    Storage::disk('local')->put($secret = "other-payments/{$other->company_id}/1/secret.jpg", 'secret');
    $path = tempnam(sys_get_temp_dir(), 'month');
    file_put_contents($path, downloadedMonth($this->user));
    $zip = new ZipArchive;
    $zip->open($path);
    $folder = 'Horizon - December 2026/'.config('month_backup.folder');
    $rows = json_decode($zip->getFromName("{$folder}/records/other_payments.json"), true);
    $rows[0] = [...$rows[0], 'company_id' => $other->company_id, 'receipt_path' => $secret, 'updated_at' => '2030-01-01 00:00:00', 'unknown' => 1];
    $zip->addFromString("{$folder}/records/other_payments.json", json_encode($rows));
    $zip->close();
    $this->actingAs($this->admin);

    importMonth($this->company, file_get_contents($path))->assertJsonValidationErrors(['upload' => 'damaged']);

    $zip->open($path);
    $list = json_decode($zip->getFromName("{$folder}/backup.json"), true);
    $list['tables']['other_payments']['hash'] = hash('sha256', json_encode($rows));
    $zip->addFromString("{$folder}/backup.json", json_encode($list));
    $zip->close();

    importMonth($this->company, file_get_contents($path))->assertOk();
    unlink($path);

    expect($this->expense->fresh())->company_id->toBe($this->company->id)->receipt_path->not->toBe($secret)
        ->and(OtherPayment::where('company_id', $other->company_id)->count())->toBe(1);
});

test('is for platform admins, and needs a copy with a backup inside', function () {
    $this->actingAs($this->user)->get(route('admin.companies.import.create', $this->company))->assertForbidden();
    $this->postJson(route('admin.companies.import.store', $this->company), ['upload' => (string) Str::uuid()])->assertForbidden();

    $this->user->forceFill(['user_role_id' => UserRole::builtIn(UserRole::OFFICE_ADMIN)->id, 'permissions' => User::expandPermissions(['*', '!salaries.*'])])->save();
    $zip = downloadedMonth($this->user->fresh());

    $this->actingAs($this->admin)->get(route('admin.companies.import.create', $this->company))->assertOk();
    importMonth($this->company, $zip)->assertJsonValidationErrors(['upload' => 'no_backup']);
    importMonth($this->company, 'not a zip')->assertJsonValidationErrors(['upload' => 'unreadable']);
});

test('every table of a company is in the backup or left out on purpose', function () {
    $known = [...array_keys(config('month_backup.tables')), ...config('month_backup.left_out')];
    $tables = collect(Schema::getTableListing(schemaQualified: false))->filter(fn (string $table) => Schema::hasColumn($table, 'company_id'));

    expect($tables->diff($known)->values()->all())->toBe([]);
});
