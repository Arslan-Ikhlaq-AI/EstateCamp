<?php

namespace App\Models;

use App\Models\Concerns\HasPlan;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Database\Factories\CompanyFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Str;

#[Fillable([
    'name',
    'legal_name',
    'short_name',
    'slug',
    'trade_license_number',
    'tax_registration_number',
    'email',
    'phone',
    'default_currency',
    'timezone',
    'status',
    'description',
    'logo_url',
    'website',
    'contact_person_name',
    'contact_person_phone',
    'contact_person_email',
    'address_line_1',
    'address_line_2',
    'city',
    'state',
    'postal_code',
    'country_code',
    'expiry_date',
    'terms_version',
    'terms_accepted_at',
    'terms_accepted_ip',
])]
class Company extends Model
{
    /** @use HasFactory<CompanyFactory> */
    use HasFactory, HasPlan, SoftDeletes;

    /**
     * The Terms of Service in force: their effective date. Change it with
     * the text in resources/js/lib/terms.js, so each company's acceptance
     * points to the words it agreed to.
     */
    public const TERMS_VERSION = '2026-11-29';

    /**
     * A tax registration number in any country's format (VAT, GST, TRN,
     * EIN and the like): letters and digits, with spaces, dots, slashes or
     * hyphens between them.
     */
    public const TAX_NUMBER_PATTERN = '/^[A-Za-z0-9][A-Za-z0-9 .\/-]{1,48}[A-Za-z0-9]$/';

    /**
     * Workspace addresses kept for the platform's own pages.
     */
    public const RESERVED_SLUGS = ['admin', 'api', 'app', 'dashboard', 'estatecamp', 'get-started', 'help', 'login', 'mail', 'onboarding', 'register', 'support', 'terms', 'www'];

    /**
     * What a company has before anything is chosen for it.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'has_team_chat' => true,
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'expiry_date' => 'date',
            'terms_accepted_at' => 'datetime',
            'disabled_features' => 'array',
            'extra_payments_in_revenue' => 'boolean',
            'has_team_chat' => 'boolean',
            'plan_ends_on' => 'immutable_date',
            'plan_free_until' => 'immutable_date',
        ];
    }

    /**
     * The pages a company can be given, by top menu, from config/permissions.php.
     *
     * @return array<string, list<string>>
     */
    public static function features(): array
    {
        return collect(config('permissions.modules'))->map(fn (array $pages) => array_keys($pages))->all();
    }

    /**
     * Whether the company may use `$page` (such as `rooms` or `payroll`):
     * every page is on until the platform switches it off, and a few can
     * never be (see `always_on`).
     */
    public function hasFeature(string $page): bool
    {
        return in_array($page, config('permissions.always_on'), true) || ! in_array($page, $this->disabled_features ?? [], true);
    }

    /**
     * Whether the company counts its extra payments (commissions, deposits
     * and extra income) as revenue, as the platform sets it on the company's
     * permissions. Off, they are kept apart from the money in and out.
     */
    public function countsExtraPaymentsAsRevenue(): bool
    {
        return (bool) $this->extra_payments_in_revenue;
    }

    /**
     * The date and time where the company works, in its own time zone, so a
     * day's attendance starts at the company's midnight rather than the server's.
     */
    public function localNow(): CarbonImmutable
    {
        return CarbonImmutable::now($this->timezone ?: config('app.timezone'));
    }

    /**
     * A free workspace address made from a company's name, numbered when the
     * plain one is taken. Removed companies keep theirs, so old links never
     * open another company.
     */
    public static function availableSlug(string $name): string
    {
        $base = rtrim(Str::substr(Str::slug($name), 0, 34), '-') ?: 'company';
        $slug = $base;

        for ($suffix = 2; in_array($slug, self::RESERVED_SLUGS, true) || self::withTrashed()->where('slug', $slug)->exists(); $suffix++) {
            $slug = "{$base}-{$suffix}";
        }

        return $slug;
    }

    /**
     * The company's own sign-in address, which opens the sign-in page under its name.
     */
    public function workspaceUrl(): string
    {
        return route('workspace', $this->slug);
    }

    /**
     * @return HasMany<User, $this>
     */
    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }

    /**
     * @return HasMany<Property, $this>
     */
    public function properties(): HasMany
    {
        return $this->hasMany(Property::class);
    }

    /**
     * @return HasMany<Room, $this>
     */
    public function rooms(): HasMany
    {
        return $this->hasMany(Room::class);
    }

    /**
     * @return HasMany<Apartment, $this>
     */
    public function apartments(): HasMany
    {
        return $this->hasMany(Apartment::class);
    }

    /**
     * @return HasMany<Shop, $this>
     */
    public function shops(): HasMany
    {
        return $this->hasMany(Shop::class);
    }

    /**
     * @return HasMany<Landlord, $this>
     */
    public function landlords(): HasMany
    {
        return $this->hasMany(Landlord::class);
    }

    /**
     * The company's own WhatsApp number, once connected, which its quotations are sent from.
     *
     * @return HasOne<WhatsappAccount, $this>
     */
    public function whatsappAccount(): HasOne
    {
        return $this->hasOne(WhatsappAccount::class);
    }

    /**
     * The kinds of quotation the company sends, each with its template.
     *
     * @return HasMany<QuotationType, $this>
     */
    public function quotationTypes(): HasMany
    {
        return $this->hasMany(QuotationType::class);
    }

    /**
     * @return HasMany<Quotation, $this>
     */
    public function quotations(): HasMany
    {
        return $this->hasMany(Quotation::class);
    }

    /**
     * Every time one of the company's quotations was sent.
     *
     * @return HasMany<QuotationSend, $this>
     */
    public function quotationSends(): HasMany
    {
        return $this->hasMany(QuotationSend::class);
    }

    /**
     * @return HasMany<HeadLease, $this>
     */
    public function headLeases(): HasMany
    {
        return $this->hasMany(HeadLease::class);
    }

    /**
     * Every cheque the company receives or issues.
     *
     * @return HasMany<Cheque, $this>
     */
    public function cheques(): HasMany
    {
        return $this->hasMany(Cheque::class);
    }

    /**
     * Every problem reported at the company's properties.
     *
     * @return HasMany<MaintenanceJob, $this>
     */
    public function maintenanceJobs(): HasMany
    {
        return $this->hasMany(MaintenanceJob::class);
    }

    /**
     * The annual maintenance contracts covering the company's properties.
     *
     * @return HasMany<MaintenanceContract, $this>
     */
    public function maintenanceContracts(): HasMany
    {
        return $this->hasMany(MaintenanceContract::class);
    }

    /**
     * Every visit on the maintenance contractors' schedules.
     *
     * @return HasMany<MaintenanceVisit, $this>
     */
    public function maintenanceVisits(): HasMany
    {
        return $this->hasMany(MaintenanceVisit::class);
    }

    /**
     * Everyone the company employs or has employed.
     *
     * @return HasMany<StaffMember, $this>
     */
    public function staffMembers(): HasMany
    {
        return $this->hasMany(StaffMember::class);
    }

    /**
     * The company's regional sub-offices.
     *
     * @return HasMany<RegionalOffice, $this>
     */
    public function regionalOffices(): HasMany
    {
        return $this->hasMany(RegionalOffice::class);
    }

    /**
     * The cities the company's properties are in, most used first, offered
     * as one-tap picks wherever a place is entered (property, regional office).
     *
     * @return list<array{country_code: string, city: string}>
     */
    public function knownPlaces(): array
    {
        return $this->properties()
            ->whereNotNull('city')
            ->groupBy('country_code', 'city')
            ->orderByRaw('count(*) desc')
            ->orderBy('city')
            ->limit(30)
            ->toBase()
            ->get(['country_code', 'city'])
            ->map(fn (object $place) => ['country_code' => $place->country_code, 'city' => $place->city])
            ->all();
    }

    /**
     * @return HasMany<StaffAttendance, $this>
     */
    public function staffAttendances(): HasMany
    {
        return $this->hasMany(StaffAttendance::class);
    }

    /**
     * Leave its staff asked for or were given.
     *
     * @return HasMany<StaffLeave, $this>
     */
    public function staffLeaves(): HasMany
    {
        return $this->hasMany(StaffLeave::class);
    }

    /**
     * Every staff salary the payroll has worked out, paid or not.
     *
     * @return HasMany<SalaryPayment, $this>
     */
    public function salaryPayments(): HasMany
    {
        return $this->hasMany(SalaryPayment::class);
    }

    /**
     * @return HasMany<Client, $this>
     */
    public function clients(): HasMany
    {
        return $this->hasMany(Client::class);
    }

    /**
     * How many people live under the company's contracts and short-term
     * rentals on `$on` (today by default), from the number each is for.
     */
    public function peopleOn(?CarbonInterface $on = null): int
    {
        return (int) $this->contracts()->runningOn($on)->sum('people_count')
            + (int) $this->roomRentals()->runningOn($on)->sum('people_count');
    }

    /**
     * @return HasMany<Contract, $this>
     */
    public function contracts(): HasMany
    {
        return $this->hasMany(Contract::class);
    }

    /**
     * Rooms rented short-term, without a contract.
     *
     * @return HasMany<RoomRental, $this>
     */
    public function roomRentals(): HasMany
    {
        return $this->hasMany(RoomRental::class);
    }

    /**
     * The people living under the company's contracts and short-term rentals.
     *
     * @return HasMany<Occupant, $this>
     */
    public function occupants(): HasMany
    {
        return $this->hasMany(Occupant::class);
    }

    /**
     * Receipts for what individuals paid towards their room rentals.
     *
     * @return HasMany<RentalPayment, $this>
     */
    public function rentalPayments(): HasMany
    {
        return $this->hasMany(RentalPayment::class);
    }

    /**
     * @return HasMany<Invoice, $this>
     */
    public function invoices(): HasMany
    {
        return $this->hasMany(Invoice::class);
    }

    /**
     * @return HasMany<Payment, $this>
     */
    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }
}
