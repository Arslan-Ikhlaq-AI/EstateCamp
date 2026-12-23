<?php

namespace App\Http\Middleware;

use App\Http\Controllers\MaintenanceContractController;
use App\Http\Controllers\MaintenanceVisitController;
use App\Models\Cheque;
use App\Models\Company;
use App\Models\Contract;
use App\Models\HeadLease;
use App\Models\HelpGuide;
use App\Models\MaintenanceContract;
use App\Models\MaintenanceVisit;
use App\Models\Property;
use App\Models\PropertyDocument;
use App\Models\Room;
use App\Models\RoomRental;
use App\Models\StaffLeave;
use App\Models\StaffMember;
use App\Models\SupportTicket;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    /**
     * Documents expiring within this many days raise a notification.
     */
    private const DOCUMENT_WARNING_DAYS = 60;

    /**
     * Leases and the trade license raise a notification this many days ahead.
     */
    private const CONTRACT_WARNING_DAYS = 90;

    /**
     * Cheques raise a notification this many days before their date.
     */
    private const CHEQUE_WARNING_DAYS = 7;

    /**
     * The root template that is loaded on the first page visit.
     *
     * @var string
     */
    protected $rootView = 'app';

    /**
     * Determine the current asset version.
     */
    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    /**
     * Define the props that are shared by default.
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        $user = $request->user();

        // Queried rather than loaded as relations, so they never end up inside `auth.user`.
        $company = $user?->company_id ? Company::find($user->company_id) : null;

        $member = $user?->staffMember;
        $permissions = $user?->permissionKeys() ?? [];

        return [
            ...parent::share($request),
            'auth' => [
                'user' => $user,
                // A staff member's sign-in shows their job.
                'role' => $user?->role()->value('name') ?? $member?->role()->value('name'),
                'company' => $company ? [
                    ...$company->only(['id', 'name', 'short_name', 'logo_url']),
                    // The plan it signed up for, shown under its name, and the last day of its free month while that runs.
                    'plan' => $company->plan === null ? null : [
                        'name' => $company->planName(),
                        'freeUntil' => $company->isInFreeMonth() ? $company->plan_free_until->toDateString() : null,
                    ],
                ] : null,
                // A staff member's sign-in: whether it reaches beyond the staff pages, its staff access, and their own page.
                'access' => $user ? ['app' => $user->canUseApp(), 'staff' => $user->staffAccess(), 'self' => $member !== null] : null,
                // Everything the user may do (see config/permissions.php), which decides what the menus and pages offer.
                'permissions' => $permissions,
                // A camp boss pays money out of the company in cash only.
                'paysOutInCashOnly' => (bool) $user?->paysOutInCashOnly(),
                // The parent super admin's company switcher: every company, and whether they are in someone else's.
                'switcher' => $user?->is_admin ? fn () => [
                    'companies' => Company::query()->orderBy('name')->get()->map(fn (Company $company) => $company->only(['id', 'name', 'short_name', 'logo_url'])),
                    'isElsewhere' => $request->session()->has(ActAsChosenCompany::SESSION_KEY),
                ] : null,
            ],
            // Each of the company's alerts goes to those who may open what it is about.
            'notifications' => fn () => [
                ...($user ? $this->supportNotifications($user) : []),
                ...($company ? $this->notifications($company, $permissions, $member) : []),
            ],
            // The team chat, for the window at the foot of every page (see ChatController).
            'chat' => $user?->canChat() ? ['userId' => $user->id, 'companyId' => $user->company_id, 'socket' => $this->chatSocket()] : null,
            // The video and guide to the page being viewed, for the header's video button.
            'pageGuide' => function () use ($user, $request): ?array {
                $guide = $user ? HelpGuide::forRoute($request->route()?->getName(), $user) : null;

                return $guide ? [...$guide->only(['key', 'title']), 'videos' => $guide->load('files')->filesByKind()['video'] ?? []] : null;
            },
            'flash' => [
                'success' => fn () => $request->session()->get('success'),
            ],
        ];
    }

    /**
     * How the browser reaches Reverb for the chat's live messages, or null
     * when it is not set up, and the window asks for news now and then. The
     * key only names the app; the secret stays on the server.
     *
     * @return array{key: string, port: int, securePort: int}|null
     */
    private function chatSocket(): ?array
    {
        $reverb = config('broadcasting.connections.reverb');

        if (config('broadcasting.default') !== 'reverb' || blank($reverb['key'])) {
            return null;
        }

        return [
            'key' => $reverb['key'],
            'port' => (int) ($reverb['browser_port'] ?: config('reverb.servers.reverb.port')),
            'securePort' => (int) ($reverb['browser_port'] ?: 443),
        ];
    }

    /**
     * The EstateCamp team's answers the user has not opened yet, and for
     * the team itself, how many tickets wait for an answer.
     *
     * @return list<array<string, mixed>>
     */
    private function supportNotifications(User $user): array
    {
        $answers = SupportTicket::query()
            ->whereBelongsTo($user)
            ->where('status', 'answered')
            ->whereNull('seen_by_user_at')
            ->latest('last_message_at')
            ->limit(10)
            ->get()
            ->map(fn (SupportTicket $ticket): array => [
                'id' => "support-{$ticket->id}",
                'type' => 'support_answered',
                'severity' => 'info',
                'title' => $ticket->subject,
                'subject' => $ticket->number(),
                'days' => null,
                'url' => route('support.show', $ticket->id),
            ])
            ->all();

        $waiting = $user->is_admin ? SupportTicket::query()->where('status', 'open')->count() : 0;

        return $waiting === 0 ? $answers : [...$answers, [
            'id' => 'support-waiting',
            'type' => 'support_waiting',
            'severity' => 'warning',
            'title' => (string) $waiting,
            'subject' => null,
            'days' => null,
            'length' => $waiting,
            'url' => route('admin.support-tickets.index', ['status' => 'open']),
        ]];
    }

    /**
     * Cheques that need someone to act: bounced ones without a replacement,
     * client cheques to deposit or still to collect, and landlord and
     * contractor cheques to write or about to clear (so the account has the funds).
     *
     * @return Collection<int, array<string, mixed>>
     */
    private function chequeNotifications(Company $company): Collection
    {
        $today = today();

        return $company->cheques()
            ->where(fn (Builder $query) => $query
                ->where(fn (Builder $query) => $query->where('status', 'bounced')->whereDoesntHave('replacement'))
                ->orWhere(fn (Builder $query) => $query->where('direction', 'received')->open()->whereDate('cheque_date', '<=', $today->copy()->addDays(self::CHEQUE_WARNING_DAYS)))
                ->orWhere(fn (Builder $query) => $query->where('direction', 'issued')->where('status', 'pending')->whereDate('cheque_date', '<=', $today->copy()->addDays(self::CHEQUE_WARNING_DAYS)))
                ->orWhere(fn (Builder $query) => $query->where('status', 'issued')->whereBetween('cheque_date', [$today, $today->copy()->addDays(self::CHEQUE_WARNING_DAYS)])))
            ->with(['chequeable' => fn (MorphTo $morph) => $morph->morphWith([
                Contract::class => ['client:id,name'],
                HeadLease::class => ['landlord:id,name'],
                RoomRental::class => ['client:id,name'],
            ])])
            ->orderBy('cheque_date')
            ->limit(30)
            ->get()
            ->filter(fn (Cheque $cheque) => $cheque->chequeable !== null)
            ->map(function (Cheque $cheque) use ($today): array {
                $agreement = $cheque->chequeable;
                $isLease = $agreement instanceof HeadLease;
                $days = (int) $today->diffInDays($cheque->status === 'bounced' ? $cheque->bounced_on : $cheque->cheque_date, false);

                $type = match ($cheque->status) {
                    'bounced' => 'cheque_bounced',
                    'issued' => 'cheque_clearing',
                    default => $cheque->direction === 'issued' ? 'cheque_to_write' : 'cheque_to_collect',
                };

                return [
                    'id' => "cheque-{$cheque->id}",
                    'type' => $type,
                    'severity' => match (true) {
                        $type === 'cheque_bounced', $days < 0 => 'critical',
                        $type === 'cheque_clearing' => 'info',
                        default => 'warning',
                    },
                    'title' => $cheque->cheque_number ?? "{$cheque->sequence} · ".match (true) {
                        $agreement instanceof Contract, $agreement instanceof MaintenanceContract => $agreement->contract_number,
                        $agreement instanceof RoomRental => $agreement->rental_number,
                        default => $agreement->lease_number,
                    },
                    'subject' => match (true) {
                        $isLease => $agreement->landlord?->name,
                        $agreement instanceof MaintenanceContract => $agreement->vendor_name,
                        default => $agreement->client?->name,
                    },
                    'days' => $days,
                    'url' => match (true) {
                        $agreement instanceof Contract => route('contracts.show', $agreement->id),
                        $agreement instanceof RoomRental => route('rentals.show', $agreement->id),
                        $agreement instanceof MaintenanceContract => route(MaintenanceContractController::routeName($agreement->service, 'show'), $agreement->id),
                        default => route('head-leases.show', $agreement->id),
                    },
                ];
            })
            ->values();
    }

    /**
     * Contractors' visits that are close (within their contract's alert
     * window) or overdue, one notification per visit; the dashboard shows
     * the same visits in its alert.
     *
     * @return Collection<int, array<string, mixed>>
     */
    private function visitNotifications(Company $company): Collection
    {
        return MaintenanceVisitController::needingAttention($company)
            ->map(fn (MaintenanceVisit $visit): array => [
                'id' => "visit-{$visit->id}",
                'type' => $visit->alertState() === 'overdue' ? 'visit_overdue' : 'visit_due',
                'severity' => $visit->daysAway() <= 1 ? 'critical' : 'warning',
                'title' => $visit->contract->property?->name ?? $visit->contract->contract_number,
                'subject' => $visit->contract->vendor_name,
                'service' => $visit->contract->service,
                'days' => $visit->daysAway(),
                'url' => route(MaintenanceContractController::routeName($visit->contract->service, 'show'), $visit->contract->id),
            ]);
    }

    /**
     * Certificates of the maintenance contracts (such as the civil defence
     * one for fire safety) that have run out or run out soon, for the
     * services `$may` let the user open. A renewed contract has its own.
     *
     * @param  callable(string): bool  $may
     * @return Collection<int, array<string, mixed>>
     */
    private function certificateNotifications(Company $company, callable $may): Collection
    {
        $services = array_values(array_filter(MaintenanceContract::SERVICES, fn (string $service) => $may("amc_{$service}.view")));

        return $services === [] ? collect() : $company->maintenanceContracts()
            ->whereIn('service', $services)
            ->whereNot('status', 'cancelled')
            ->whereDoesntHave('renewal')
            ->whereDate('certificate_expires_on', '<=', today()->addDays(self::DOCUMENT_WARNING_DAYS))
            ->with('property:id,name')
            ->get()
            ->map(function (MaintenanceContract $contract): array {
                $days = (int) today()->diffInDays($contract->certificate_expires_on, false);

                return [
                    'id' => "certificate-{$contract->id}",
                    'type' => $days < 0 ? 'certificate_expired' : 'certificate_expiring',
                    'severity' => $days < 0 ? 'critical' : ($days <= 30 ? 'warning' : 'info'),
                    'title' => $contract->certificate_number ?? $contract->contract_number,
                    'subject' => $contract->property?->name,
                    'service' => $contract->service,
                    'days' => $days,
                    'url' => route(MaintenanceContractController::routeName($contract->service, 'show'), $contract->id),
                ];
            });
    }

    /**
     * Identity documents of staff still employed that have run out or run
     * out soon, one notification per document.
     *
     * @return Collection<int, array<string, mixed>>
     */
    private function staffDocumentNotifications(Company $company): Collection
    {
        return $company->staffMembers()
            ->current()
            ->documentsExpiring(null, today()->addDays(StaffMember::DOCUMENT_WARNING_DAYS))
            ->limit(50)
            ->get()
            ->flatMap(fn (StaffMember $member) => collect($member->identityDocuments())
                ->filter(fn (array $document) => $document['days'] !== null && $document['days'] <= StaffMember::DOCUMENT_WARNING_DAYS)
                ->map(fn (array $document): array => [
                    'id' => "staff-{$member->id}-{$document['type']}",
                    'type' => $document['days'] < 0 ? 'staff_document_expired' : 'staff_document_expiring',
                    'severity' => $document['days'] < 0 ? 'critical' : ($document['days'] <= 30 ? 'warning' : 'info'),
                    'title' => $member->full_name,
                    'subject' => $document['type'],
                    'days' => $document['days'],
                    'url' => route('staff.show', $member->id),
                ]))
            ->values();
    }

    /**
     * Leave requests waiting for a decision, soonest first, one notification
     * each; `$member`'s own are left out, since someone else decides them.
     *
     * @return Collection<int, array<string, mixed>>
     */
    private function leaveRequestNotifications(Company $company, ?StaffMember $member): Collection
    {
        $today = CarbonImmutable::parse($company->localNow()->toDateString());

        return $company->staffLeaves()
            ->where('status', 'pending')
            ->when($member, fn (Builder $query, StaffMember $member) => $query->where('staff_member_id', '!=', $member->id))
            ->whereHas('staffMember')
            ->with('staffMember:id,full_name')
            ->orderBy('starts_on')
            ->limit(50)
            ->get()
            ->map(fn (StaffLeave $leave): array => [
                'id' => "leave-{$leave->id}",
                'type' => 'leave_requested',
                'severity' => 'warning',
                'title' => $leave->staffMember->full_name,
                'subject' => $leave->type,
                'days' => (int) $today->diffInDays($leave->starts_on, false),
                'length' => $leave->days,
                'url' => route('leave.show', $leave->id),
            ]);
    }

    /**
     * Decisions on `$member`'s own leave requests from the last week.
     *
     * @return Collection<int, array<string, mixed>>
     */
    private function ownLeaveNotifications(StaffMember $member): Collection
    {
        return $member->leaves()
            ->where('is_request', true)
            ->whereIn('status', ['approved', 'rejected'])
            ->where('decided_at', '>=', now()->subWeek())
            ->orderByDesc('decided_at')
            ->get()
            ->map(fn (StaffLeave $leave): array => [
                'id' => "my-leave-{$leave->id}",
                'type' => $leave->isApproved() ? 'leave_approved' : 'leave_rejected',
                'severity' => $leave->isApproved() ? 'info' : 'warning',
                'title' => $leave->type,
                'subject' => $leave->isApproved() ? ($leave->is_paid ? 'paid' : 'unpaid') : null,
                'days' => null,
                'length' => $leave->days,
                'url' => route('my.leave'),
            ]);
    }

    /**
     * Things in the company that need attention, most urgent first, of the
     * kinds the user's `$permissions` let them open, and for a staff member
     * (`$member`) news of their own leave. Each entry carries data rather
     * than a sentence so the client can word it in the user's language.
     *
     * @param  list<string>  $permissions
     * @return array<int, array{id: string, type: string, severity: string, title: string, subject: string|null, service?: string, documentType?: string, days: int|null, length?: int, url: string}>
     */
    private function notifications(Company $company, array $permissions, ?StaffMember $member): array
    {
        $today = today();
        $may = fn (string $permission) => in_array($permission, $permissions, true);

        $documents = ! $may('properties.view') ? collect() : PropertyDocument::query()
            ->whereHas('property', fn (Builder $query) => $query->whereBelongsTo($company))
            ->whereNotNull('expires_on')
            ->whereDate('expires_on', '<=', $today->copy()->addDays(self::DOCUMENT_WARNING_DAYS))
            ->with('property:id,name')
            ->get()
            ->map(function (PropertyDocument $document) use ($today): array {
                $days = (int) $today->diffInDays($document->expires_on, false);

                return [
                    'id' => "document-{$document->id}",
                    'type' => $days < 0 ? 'document_expired' : 'document_expiring',
                    'severity' => $days < 0 ? 'critical' : ($days <= 30 ? 'warning' : 'info'),
                    'title' => $document->title,
                    'documentType' => $document->document_type,
                    'subject' => $document->property->name,
                    'days' => $days,
                    'url' => route('properties.show', $document->property_id),
                ];
            });

        $leases = ! $may('properties.view') ? collect() : $company->properties()
            ->where('ownership_type', 'leased')
            ->whereNotNull('lease_end_date')
            ->whereDate('lease_end_date', '<=', $today->copy()->addDays(self::CONTRACT_WARNING_DAYS))
            ->with('landlord:id,name')
            ->get()
            ->map(function (Property $property) use ($today): array {
                $days = (int) $today->diffInDays($property->lease_end_date, false);

                return [
                    'id' => "lease-{$property->id}",
                    'type' => $days < 0 ? 'lease_ended' : 'lease_ending',
                    'severity' => $days < 0 ? 'critical' : 'warning',
                    'title' => $property->name,
                    'subject' => $property->landlord?->name,
                    'days' => $days,
                    'url' => route('properties.index'),
                ];
            });

        $rooms = ! $may('rooms.view') ? collect() : $company->rooms()
            ->where('status', 'under_maintenance')
            ->with('property:id,name')
            ->get()
            ->map(fn (Room $room): array => [
                'id' => "room-{$room->id}",
                'type' => 'room_maintenance',
                'severity' => 'info',
                'title' => $room->room_number,
                'subject' => $room->property->name,
                'days' => null,
                'url' => route('rooms.index', ['status' => ['under_maintenance']]),
            ]);

        $license = collect();

        if ($may('company_profile.view') && $company->expiry_date?->lte($today->copy()->addDays(self::CONTRACT_WARNING_DAYS))) {
            $days = (int) $today->diffInDays($company->expiry_date, false);

            $license->push([
                'id' => "license-{$company->id}",
                'type' => $days < 0 ? 'license_expired' : 'license_expiring',
                'severity' => $days < 0 ? 'critical' : 'warning',
                'title' => $company->trade_license_number ?? $company->name,
                'subject' => $company->name,
                'days' => $days,
                'url' => route('configuration.company'),
            ]);
        }

        $severityOrder = ['critical' => 0, 'warning' => 1, 'info' => 2];

        return $license
            ->concat($may('amc_visits.view') ? $this->visitNotifications($company) : [])
            ->concat($may('cheques.view') ? $this->chequeNotifications($company) : [])
            ->concat($documents)
            ->concat($this->certificateNotifications($company, $may))
            ->concat($may('staff.view') ? $this->staffDocumentNotifications($company) : [])
            ->concat($may('leave.manage') ? $this->leaveRequestNotifications($company, $member) : [])
            ->concat($member ? $this->ownLeaveNotifications($member) : [])
            ->concat($leases)
            ->concat($rooms)
            ->sortBy([
                fn (array $a, array $b) => $severityOrder[$a['severity']] <=> $severityOrder[$b['severity']],
                fn (array $a, array $b) => ($a['days'] ?? PHP_INT_MAX) <=> ($b['days'] ?? PHP_INT_MAX),
            ])
            ->values()
            ->all();
    }
}
