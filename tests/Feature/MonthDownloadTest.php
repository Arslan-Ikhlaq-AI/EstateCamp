<?php

use App\Models\MonthDownload;
use App\Models\OtherPayment;
use App\Models\Property;
use App\Models\PropertyIncome;
use App\Models\User;
use App\Models\UserRole;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->travelTo(now()->setDate(2026, 12, 31)->setTime(10, 0));

    $this->property = Property::factory()->create(['name' => 'Al Quoz Camp']);
    $this->company = $this->property->company;
    $this->company->forceFill(['name' => 'Horizon', 'timezone' => 'Asia/Dubai'])->save();
    $this->user = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::SUPER_ADMIN)->id]);
    $this->offered = fn (?string $month) => $this->actingAs($this->user)->get(route('dashboard'))
        ->assertInertia(fn (Assert $page) => $page->where('monthDownload.offered', $month));
});

/**
 * Everything in a downloaded zip: each file's text by its path, a workbook's
 * being that of all its sheets.
 *
 * @return array<string, string>
 */
function contentsOfZip(TestResponse $response): array
{
    $read = function (string $path): array {
        $zip = new ZipArchive;
        expect($zip->open($path))->toBeTrue();
        $files = [];

        for ($index = 0; $index < $zip->numFiles; $index++) {
            $files[$zip->getNameIndex($index)] = $zip->getFromIndex($index);
        }

        return $files;
    };

    $zipPath = $response->baseResponse->getFile()->getPathname();
    $contents = $read($zipPath);
    // Nothing is sent in a test, so the zip is still there.
    unlink($zipPath);

    return collect($contents)->map(function (string $contents, string $name) use ($read) {
        if (! str_ends_with($name, '.xlsx')) {
            return $contents;
        }

        file_put_contents($path = tempnam(sys_get_temp_dir(), 'workbook'), $contents);
        $sheets = collect($read($path))->filter(fn (string $xml, string $part) => str_starts_with($part, 'xl/worksheets/'));
        unlink($path);
        $sheets->each(fn (string $xml) => expect(simplexml_load_string($xml))->not->toBeFalse());

        return $sheets->implode("\n");
    })->all();
}

test('downloads the records, receipts and totals of the month only', function () {
    Storage::fake('local');
    $expense = fn (array $attributes) => OtherPayment::factory()->create(['company_id' => $this->company->id, 'property_id' => $this->property->id, 'status' => 'paid', 'method' => 'cash', ...$attributes]);
    $december = $expense(['title' => 'New pump & pipes', 'amount' => 300, 'payment_date' => '2026-12-05']);
    $december->storeReceipt(UploadedFile::fake()->image('receipt.jpg'));
    $expense(['title' => 'November paint', 'amount' => 111, 'payment_date' => '2026-11-30']);
    PropertyIncome::factory()->create(['company_id' => $this->company->id, 'property_id' => $this->property->id, 'status' => 'received', 'amount' => 1000, 'received_on' => '2026-12-31', 'method' => 'cash']);

    $response = $this->actingAs($this->user)->get(route('month-download', '2026-12'))->assertOk()->assertDownload();
    $files = contentsOfZip($response);

    expect(array_keys($files))->toContain('Horizon - December 2026/01 Summary.xlsx', 'Horizon - December 2026/05 Occupancy.xlsx')
        ->toContain("Horizon - December 2026/Receipts and photos/Payments and expenses/{$december->payment_number}.jpg")
        ->and($files['Horizon - December 2026/03 Expenses.xlsx'])->toContain('New pump &amp; pipes')->not->toContain('November paint')
        // 1,000 received less 300 paid out.
        ->and($files['Horizon - December 2026/01 Summary.xlsx'])->toContain('<v>700</v>');
});

test('names the files in Arabic when asked to', function () {
    $files = contentsOfZip($this->actingAs($this->user)->get(route('month-download', ['month' => '2026-12', 'lang' => 'ar']))->assertOk());

    expect(array_key_first($files))->toContain('ديسمبر 2026/01 الملخص.xlsx');
});

test('offers the month on its last day and the first week after, until it is downloaded', function () {
    $this->travelTo(now()->setDate(2026, 12, 30));
    ($this->offered)(null);

    $this->travelTo(now()->setDate(2026, 12, 31));
    ($this->offered)('2026-12');

    $this->travelTo(now()->setDate(2027, 1, 7));
    ($this->offered)('2026-12');

    contentsOfZip($this->actingAs($this->user)->get(route('month-download', '2026-12'))->assertOk());
    ($this->offered)(null);
    expect(MonthDownload::sole())->month->toBe('2026-12')->user_id->toBe($this->user->id);

    $this->travelTo(now()->setDate(2027, 1, 31));
    ($this->offered)('2027-01');
});

test('is refused to camp roles and for a month still to come', function () {
    $boss = User::factory()->create(['company_id' => $this->company->id, 'user_role_id' => UserRole::builtIn(UserRole::CAMP_BOSS)->id]);
    $boss->properties()->attach($this->property);
    // Not even with it ticked for them, along with the dashboard that offers it.
    $boss->forceFill(['permissions' => ['dashboard.view', 'month_download.view']])->save();

    $this->actingAs($boss)->get(route('month-download', '2026-12'))->assertForbidden();
    $this->actingAs($boss)->get(route('dashboard'))->assertInertia(fn (Assert $page) => $page->where('monthDownload', null));
    $this->actingAs($this->user)->get(route('month-download', '2027-01'))->assertNotFound();
});

test('leaves salaries out for someone who may not see them', function () {
    // A super admin sees everything whatever is ticked.
    $this->user->forceFill(['user_role_id' => UserRole::builtIn(UserRole::OFFICE_ADMIN)->id, 'permissions' => User::expandPermissions(['*', '!salaries.*'])])->save();

    $files = contentsOfZip($this->actingAs($this->user)->get(route('month-download', '2026-12'))->assertOk());

    expect($files['Horizon - December 2026/08 Staff and salaries.xlsx'])->not->toContain('Net pay')
        ->and($files['Horizon - December 2026/01 Summary.xlsx'])->toContain('Salaries are not included');
});
