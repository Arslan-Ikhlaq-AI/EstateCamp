<?php

namespace App\Models;

use App\Models\Concerns\LimitedToCamps;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Database\Factories\ChequeFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * One cheque, the main record of money moving under an agreement: received
 * from a client under a Contract or from an individual under a RoomRental,
 * or issued to a landlord under a HeadLease (vendors' service contracts
 * will issue them too).
 *
 * A received cheque goes pending (expected, not collected yet) → received
 * (in hand) → deposited → cleared, or bounces. Clearing it records a client
 * Payment and settles the contract's invoices, or gives the tenant of a
 * room rental their receipt. An issued cheque goes pending
 * (not written yet) → issued (handed over) → cleared, or bounces. A bounced
 * cheque is replaced by a new one for the same period.
 *
 * Those stages are the cheque's `status`. What people see is one of the
 * company's named ChequeStatus entries for that stage (such as Submitted
 * or Approved), and moveTo() moves a cheque between them, noting each move
 * in its history.
 *
 * Photos of the cheque are kept on the private disk, because they show bank
 * account details; they are served only to the company's own users.
 */
#[Fillable([
    'cheque_date',
    'amount',
    'cheque_number',
    'bank_name',
    'account_holder',
    'notes',
])]
class Cheque extends Model
{
    /** @use HasFactory<ChequeFactory> */
    use HasFactory, LimitedToCamps;

    public const DIRECTIONS = ['received', 'issued'];

    public const PURPOSES = ['rent', 'security_deposit'];

    public const STATUSES = ['pending', 'received', 'issued', 'deposited', 'cleared', 'bounced', 'returned', 'cancelled'];

    /**
     * The statuses a cheque in each direction moves through.
     */
    public const DIRECTION_STATUSES = [
        'received' => ['pending', 'received', 'deposited', 'cleared', 'bounced', 'returned', 'cancelled'],
        'issued' => ['pending', 'issued', 'cleared', 'bounced', 'cancelled'],
    ];

    /**
     * Statuses of a cheque whose money has not moved yet.
     */
    public const OPEN_STATUSES = ['pending', 'received', 'issued', 'deposited'];

    /**
     * The only statuses people see: pending (not collected yet), collected
     * (received), submitted (deposited at the bank), approved (cleared),
     * bounced or cancelled. A cheque handed over to a landlord reads as
     * pending until it is approved, and one handed back as cancelled.
     */
    public const SHOWN_STATUSES = ['pending', 'received', 'deposited', 'cleared', 'bounced', 'cancelled'];

    /**
     * The status each stage is shown as.
     */
    public const SHOWN_AS = [
        'pending' => 'pending',
        'received' => 'received',
        'issued' => 'pending',
        'deposited' => 'deposited',
        'cleared' => 'cleared',
        'bounced' => 'bounced',
        'returned' => 'cancelled',
        'cancelled' => 'cancelled',
    ];

    /**
     * Statuses before the cheque reaches the bank, while its date, amount and details can still change.
     */
    public const EDITABLE_STATUSES = ['pending', 'received', 'issued'];

    /**
     * The step that takes a cheque into each stage. The others (expected,
     * in hand, handed over) follow from whether its details are recorded.
     */
    public const STAGE_ACTIONS = ['deposited' => 'deposit', 'cleared' => 'clear', 'bounced' => 'bounce', 'returned' => 'return', 'cancelled' => 'cancel'];

    /**
     * How far along a client's cheque is: not collected, collected,
     * submitted, then approved or bounced. It can step back to any earlier
     * one, to put right a status chosen by mistake.
     */
    public const CLIENT_STEPS = ['pending' => 0, 'received' => 1, 'deposited' => 2, 'cleared' => 3, 'bounced' => 3];

    /**
     * The disk holding cheque photos.
     */
    public const IMAGE_DISK = 'local';

    /**
     * How a client contract cheque can be settled instead of being cashed:
     * the client pays its amount in cash or by bank transfer and takes the
     * cheque back.
     */
    public const SETTLEMENT_METHODS = ['cash', 'bank_transfer'];

    /**
     * Where a settled cheque is: kept in the office, or handed back to the
     * client.
     */
    public const CUSTODY = ['office', 'client'];

    /**
     * Setting the stage sets the company's status for it too: the one the
     * cheque already has when it stays in its stage, otherwise the stage's
     * first. Kept here rather than in a model event so it holds while seeding.
     *
     * @return Attribute<string, string>
     */
    protected function status(): Attribute
    {
        return Attribute::make(set: function (string $stage, array $attributes): array {
            if (($attributes['status'] ?? null) === $stage && isset($attributes['cheque_status_id'])) {
                return ['status' => $stage];
            }

            $this->unsetRelation('chequeStatus');

            return ['status' => $stage, 'cheque_status_id' => ChequeStatus::firstIn($stage)?->id];
        });
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'sequence' => 'integer',
            'period_start' => 'date',
            'period_end' => 'date',
            'cheque_date' => 'date',
            'amount' => 'decimal:2',
            'handed_over_on' => 'date',
            'deposited_on' => 'date',
            'cleared_on' => 'date',
            'bounced_on' => 'date',
            'settled_on' => 'date',
            'returned_to_client_on' => 'date',
        ];
    }

    /**
     * The periods a schedule of cheques covers, one every `$months` months
     * from `$start`, the last one cut short at `$end`. Chained periods each
     * start the day after the previous one ends, as invoices do; anchored
     * ones start `$months` apart from `$start`, as landlord instalments do.
     *
     * @return list<array{0: CarbonImmutable, 1: CarbonImmutable}>
     */
    public static function periods(CarbonInterface $start, CarbonInterface $end, int $months, bool $chained = true): array
    {
        $start = $start->toImmutable()->startOfDay();
        $end = $end->toImmutable()->startOfDay();
        $periods = [];
        $from = $start;

        for ($index = 1; $index <= 600 && $from->lte($end); $index++) {
            $next = $chained ? $from->addMonthsNoOverflow($months) : $start->addMonthsNoOverflow($months * $index);
            $to = $next->subDay();
            $periods[] = [$from, $to->gt($end) ? $end : $to];
            $from = $next;
        }

        return $periods;
    }

    /**
     * The periods of a schedule paid `$perYear` times a year (one to twelve),
     * falling whole months from `$start`: evenly when the count divides
     * twelve (every three months for four a year), otherwise as evenly as
     * whole months allow (five a year fall 0, 2, 4, 7 and 9 months into each
     * year). The last one is cut short at `$end`.
     *
     * @return list<array{0: CarbonImmutable, 1: CarbonImmutable}>
     */
    public static function yearlyPeriods(CarbonInterface $start, CarbonInterface $end, int $perYear): array
    {
        $start = $start->toImmutable()->startOfDay();
        $end = $end->toImmutable()->startOfDay();
        $monthsIn = fn (int $index) => 12 * intdiv($index, $perYear) + intdiv(12 * ($index % $perYear), $perYear);
        $periods = [];

        for ($index = 0; $index < 600; $index++) {
            $from = $start->addMonthsNoOverflow($monthsIn($index));

            if ($from->gt($end)) {
                break;
            }

            $to = $start->addMonthsNoOverflow($monthsIn($index + 1))->subDay();
            $periods[] = [$from, $to->gt($end) ? $end : $to];
        }

        return $periods;
    }

    /**
     * The agreement year that today falls in (the first one before it starts,
     * the last one after it ends). Cheques dated up to the end of this year
     * must be collected now, with their photo; later ones can follow.
     *
     * @return array{0: CarbonImmutable, 1: CarbonImmutable}
     */
    public static function currentYear(CarbonInterface $start, CarbonInterface $end, ?CarbonInterface $today = null): array
    {
        $today = ($today ?? today())->toImmutable();
        $yearStart = $start->toImmutable()->startOfDay();

        while ($yearStart->addYearNoOverflow()->lte($today) && $yearStart->addYearNoOverflow()->lte($end)) {
            $yearStart = $yearStart->addYearNoOverflow();
        }

        $yearEnd = $yearStart->addYearNoOverflow()->subDay();

        return [$yearStart, $yearEnd->gt($end) ? $end->toImmutable()->startOfDay() : $yearEnd];
    }

    /**
     * The key of a place in a schedule, such as "rent:3".
     */
    public static function key(string $purpose, int $sequence): string
    {
        return "{$purpose}:{$sequence}";
    }

    public function scheduleKey(): string
    {
        return self::key($this->purpose, $this->sequence);
    }

    /**
     * The status of a cheque with its details recorded: in hand for one
     * received, handed over for one issued.
     */
    public function heldStatus(): string
    {
        return $this->direction === 'received' ? 'received' : 'issued';
    }

    public function hasDetails(): bool
    {
        return filled($this->cheque_number) && filled($this->bank_name);
    }

    public function isEditable(): bool
    {
        return in_array($this->status, self::EDITABLE_STATUSES, true);
    }

    public function isOpen(): bool
    {
        return in_array($this->status, self::OPEN_STATUSES, true);
    }

    /**
     * An open cheque whose date has passed: overdue to collect (received)
     * or to pay (issued).
     */
    public function isOverdue(): bool
    {
        return $this->isOpen() && $this->cheque_date->lt(today());
    }

    /**
     * The stages that a shown status stands for.
     *
     * @param  list<string>  $shown
     * @return list<string>
     */
    public static function stagesShownAs(array $shown): array
    {
        return array_keys(array_filter(self::SHOWN_AS, fn (string $as) => in_array($as, $shown, true)));
    }

    /**
     * Still waiting for its details although its agreement year has come.
     * A room rental's cheques have no schedule, so they are never due this way.
     */
    public function isDueNow(): bool
    {
        if ($this->status !== 'pending' || ! $this->chequeable || $this->chequeable instanceof RoomRental) {
            return false;
        }

        [, $yearEnd] = $this->chequeable->currentChequeYear();

        return $this->cheque_date->lte($yearEnd);
    }

    /**
     * What can happen to the cheque next. A client's cheque goes one step
     * at a time: collected (by recording its details, not an action here),
     * then submitted to the bank, then approved (cleared) or bounced. One
     * to a landlord can be approved or bounced at once, handed over on the way.
     *
     * @return list<string>
     */
    public function allowedActions(): array
    {
        if ($this->direction === 'received') {
            return match ($this->status) {
                'pending' => ['cancel'],
                'received' => ['deposit', 'return', 'cancel'],
                'deposited' => ['clear', 'bounce'],
                'cleared' => ['bounce'],
                default => [],
            };
        }

        return match ($this->status) {
            'pending' => ['clear', 'bounce', 'cancel'],
            'issued' => ['clear', 'bounce', 'cancel'],
            'cleared' => ['bounce'],
            default => [],
        };
    }

    public function canBeReplaced(): bool
    {
        return $this->status === 'bounced' && ! $this->replacement()->exists();
    }

    /**
     * Whether the cheque can be approved (its money marked as moved) now:
     * a client's once it is submitted to the bank, one to a landlord any
     * time before it is cleared, bounced or cancelled.
     */
    public function canBeSettled(): bool
    {
        return $this->direction === 'received' ? $this->status === 'deposited' : $this->isOpen();
    }

    /**
     * Approve the cheque on `$on`: its money moved, taking the cleared
     * stage's first status, with the steps it skipped taken on the way.
     *
     * @throws ValidationException When the cheque cannot be approved now.
     */
    public function settle(CarbonInterface $on, ?string $note = null, ?User $by = null): void
    {
        if (! $this->canBeSettled()) {
            throw ValidationException::withMessages(['cheque' => 'This cheque cannot be approved now.']);
        }

        $this->moveTo(ChequeStatus::firstIn('cleared'), $on, $note, by: $by);
    }

    /**
     * Whether the cheque can go back to unpaid: one marked cleared, or
     * bounced and not replaced yet.
     */
    public function canBeSettledOtherwise(): bool
    {
        return $this->direction === 'received'
            && $this->chequeable_type === (new Contract)->getMorphClass()
            && in_array($this->status, ['received', 'deposited'], true);
    }

    public function isSettledOtherwise(): bool
    {
        return $this->settled_by !== null;
    }

    /**
     * Settle a collected or submitted client contract cheque another way:
     * the client paid its amount in cash or by bank transfer on `$on` and
     * the cheque is no longer to be cashed. That payment is recorded on
     * the contract as the cheque's would have been, paying its invoices,
     * so it counts as received; the cheque leaves the cheques to cash and
     * is kept in the office, or handed straight back to the client. The
     * proof of the payment is kept, and the history says it all.
     *
     * @throws ValidationException When the cheque cannot be settled this way.
     */
    public function settleOtherwise(string $method, CarbonInterface $on, string $custody, UploadedFile $proof, ?string $note = null, ?User $by = null): void
    {
        if (! $this->canBeSettledOtherwise()) {
            throw ValidationException::withMessages(['cheque' => 'Only a collected or submitted client contract cheque can be settled by cash or transfer.']);
        }

        DB::transaction(function () use ($method, $on, $custody, $proof, $note, $by) {
            $previousId = $this->cheque_status_id;

            $this->forceFill([
                'status' => 'returned',
                'settled_by' => $method,
                'settled_on' => $on,
                'custody' => $custody,
                'returned_to_client_on' => $custody === 'client' ? $on : null,
            ])->save();
            $this->storeSettlementProof($proof);
            $this->settleContract($this->chequeable, $on, $method);

            $how = $method === 'cash' ? 'cash' : 'bank transfer';
            $where = $custody === 'client' ? 'cheque handed back to the client' : 'cheque kept in the office';
            $this->recordUpdate($previousId, $on, implode(' · ', array_filter(["Settled by {$how}", $where, $note], 'filled')), $by);
        });
    }

    /**
     * Hand a settled cheque kept in the office back to the client on `$on`.
     *
     * @throws ValidationException When the cheque is not settled and kept in the office.
     */
    public function handBackToClient(CarbonInterface $on, ?string $note = null, ?User $by = null): void
    {
        if (! $this->isSettledOtherwise() || $this->custody !== 'office') {
            throw ValidationException::withMessages(['cheque' => 'Only a settled cheque kept in the office can be handed back.']);
        }

        DB::transaction(function () use ($on, $note, $by) {
            $this->forceFill(['custody' => 'client', 'returned_to_client_on' => $on])->save();
            $this->recordUpdate($this->cheque_status_id, $on, implode(' · ', array_filter(['Cheque handed back to the client', $note], 'filled')), $by);
        });
    }

    public function storeSettlementProof(UploadedFile $file): void
    {
        if ($this->settlement_proof_path) {
            Storage::disk(self::IMAGE_DISK)->delete($this->settlement_proof_path);
        }

        $path = $file->storeAs(
            "cheques/{$this->company_id}/{$this->id}",
            'settlement-'.Str::random(12).'.'.($file->extension() ?: 'jpg'),
            self::IMAGE_DISK,
        );

        $this->forceFill(['settlement_proof_path' => $path, 'settlement_proof_name' => Str::limit($file->getClientOriginalName(), 250, '')])->save();
    }

    public function canBeReopened(): bool
    {
        return $this->status === 'cleared' || ($this->status === 'bounced' && $this->replacement === null);
    }

    /**
     * Take a cheque marked cleared or bounced by mistake back to unpaid on
     * `$on`: in hand (or handed over) when its number and bank are
     * recorded, otherwise still expected. The client payment made from it
     * is deleted and taken off its invoices, and a tenant's receipt from it
     * voided and let go of the cheque, so clearing it later records them
     * afresh.
     *
     * @throws ValidationException When the cheque is neither cleared nor bounced.
     */
    public function reopen(CarbonInterface $on, ?string $note = null, ?User $by = null): void
    {
        if (! $this->canBeReopened()) {
            throw ValidationException::withMessages(['cheque' => 'Only a cleared or bounced cheque can be marked unpaid.']);
        }

        DB::transaction(function () use ($on, $note, $by) {
            $previousId = $this->cheque_status_id;

            $this->undoMoney($on);

            $status = $this->hasDetails() ? $this->heldStatus() : 'pending';

            $this->forceFill([
                'status' => $status,
                'handed_over_on' => $status === 'pending' ? null : ($this->handed_over_on ?? $on),
                'deposited_on' => null,
                'cleared_on' => null,
                'bounced_on' => null,
                'bounce_reason' => null,
            ])->save();

            $this->recordUpdate($previousId, $on, $note, $by);
        });
    }

    /**
     * The earlier steps a client's cheque can be put back to: any before
     * the one it is in, and a bounced one not replaced yet to approved too.
     *
     * @return list<string>
     */
    public function stagesBack(): array
    {
        $step = self::CLIENT_STEPS[$this->status] ?? null;

        if ($this->direction !== 'received' || $step === null || ($this->status === 'bounced' && $this->replacement()->exists())) {
            return [];
        }

        $back = array_keys(array_filter(self::CLIENT_STEPS, fn (int $earlier) => $earlier < $step));

        return $this->status === 'bounced' ? [...$back, 'cleared'] : $back;
    }

    /**
     * Whether moving to `$status` puts the cheque back a step.
     */
    public function stepsBackTo(ChequeStatus $status): bool
    {
        return $status->stage !== $this->status && in_array($status->stage, $this->stagesBack(), true);
    }

    /**
     * Whether the cheque can move to `$status` now: another status of the
     * stage it is in, one of a stage its next step leads to, or an earlier
     * step of a client's cheque.
     */
    public function canMoveTo(ChequeStatus $status): bool
    {
        if ($status->id === $this->cheque_status_id) {
            return false;
        }

        if ($this->stepsBackTo($status)) {
            return true;
        }

        return $status->stage === $this->status || in_array(self::STAGE_ACTIONS[$status->stage] ?? null, $this->allowedActions(), true);
    }

    /**
     * Move the cheque to one of the company's statuses on `$on`, noting it
     * in its history. Another status of the same stage only changes what
     * the cheque is called; one of a later stage takes the step into it
     * (deposit, clear, bounce, hand back or cancel) with all that it does.
     * A cheque still expected or in hand that is cleared or bounced first
     * takes the steps it skipped.
     *
     * @throws ValidationException When the cheque cannot move to that status now.
     */
    public function moveTo(ChequeStatus $status, CarbonInterface $on, ?string $note = null, ?string $reason = null, ?User $by = null): void
    {
        if (! $this->canMoveTo($status)) {
            throw ValidationException::withMessages(['cheque_status_id' => "This cheque cannot move to {$status->name} from {$this->chequeStatus?->name}."]);
        }

        DB::transaction(function () use ($status, $on, $note, $reason, $by) {
            $previousId = $this->cheque_status_id;

            if ($this->stepsBackTo($status)) {
                // A bounced cheque approved after all goes back to the bank first.
                $this->stepBack($status->stage === 'cleared' ? 'deposited' : $status->stage, $on, $status->stage === 'cleared' ? null : $status);

                if ($status->stage === 'cleared') {
                    $this->clear($on, $status);
                }

                $this->recordUpdate($previousId, $on, implode(' · ', array_filter([$reason, $note], 'filled')) ?: null, $by);

                return;
            }

            $action = $status->stage === $this->status ? 'rename' : self::STAGE_ACTIONS[$status->stage];

            if (in_array($action, ['clear', 'bounce'], true)) {
                $this->catchUp($on);
            }

            match ($action) {
                'rename' => $this->forceFill(['cheque_status_id' => $status->id])->save(),
                'deposit' => $this->deposit($on, $status),
                'clear' => $this->clear($on, $status),
                'bounce' => $this->bounce($on, $reason, $status),
                'return' => $this->markReturned($on, $note, $status),
                'cancel' => $this->cancel($note, $status),
            };

            $this->recordUpdate($previousId, $on, implode(' · ', array_filter([$reason, $note], 'filled')) ?: null, $by);
        });
    }

    /**
     * Fill in what the user entered for this cheque: an adjusted date or
     * amount, the cheque's details and its photos. When the entry says
     * whether the cheque is `collected` (the client contract form does),
     * that decides whether it is in hand or still expected; otherwise a
     * cheque with its number and bank recorded counts as in hand (or handed
     * over) and one without them as still expected.
     *
     * @param  array<string, mixed>  $entry
     */
    public function applyEntry(array $entry, ?User $by = null): void
    {
        foreach (['cheque_date', 'amount'] as $field) {
            if (filled($entry[$field] ?? null)) {
                $this->{$field} = $entry[$field];
            }
        }

        foreach (['cheque_number', 'bank_name', 'account_holder'] as $field) {
            if (array_key_exists($field, $entry)) {
                $this->{$field} = filled($entry[$field]) ? trim((string) $entry[$field]) : null;
            }
        }

        $this->recorded_by ??= $by?->id;
        $this->save();

        foreach (['front', 'back'] as $side) {
            if (! empty($entry["remove_{$side}_image"])) {
                $this->removeImage($side);
            }

            if (($entry["{$side}_image"] ?? null) instanceof UploadedFile) {
                $this->storeImage($entry["{$side}_image"], $side);
            }
        }

        $this->refreshHeldStatus($by, isset($entry['collected']) ? (bool) $entry['collected'] : null);
    }

    /**
     * Keep a not-yet-presented cheque's status in step with whether it is
     * in hand, noting it in the history when it moves in or out of hand.
     * `$isCollected` says so outright; left out, a cheque is in hand once
     * its number and bank are recorded.
     */
    public function refreshHeldStatus(?User $by = null, ?bool $isCollected = null): void
    {
        if (! $this->isEditable()) {
            return;
        }

        $status = ($isCollected ?? $this->hasDetails()) ? $this->heldStatus() : 'pending';
        $previousId = $this->cheque_status_id;
        $changed = $status !== $this->status;

        $this->forceFill([
            'status' => $status,
            'handed_over_on' => $status === 'pending' ? null : ($this->handed_over_on ?? today()),
        ])->save();

        if ($changed) {
            $this->recordUpdate($previousId, today(), null, $by);
        }
    }

    /**
     * Save a photo of one side of the cheque, replacing any earlier one.
     */
    public function storeImage(UploadedFile $file, string $side): void
    {
        $this->removeImage($side);

        $path = $file->storeAs(
            "cheques/{$this->company_id}/{$this->id}",
            "{$side}-".Str::random(12).'.'.($file->extension() ?: 'jpg'),
            self::IMAGE_DISK,
        );

        $this->forceFill(["{$side}_image_path" => $path])->save();
    }

    public function removeImage(string $side): void
    {
        $column = "{$side}_image_path";

        if ($this->{$column}) {
            Storage::disk(self::IMAGE_DISK)->delete($this->{$column});
            $this->forceFill([$column => null])->save();
        }
    }

    /**
     * The name a download of the cheque's photos goes by, without extension:
     * "cheque-" and its number, or its id while it has none.
     */
    public function photoFileName(): string
    {
        return 'cheque-'.(Str::slug((string) $this->cheque_number) ?: $this->id);
    }

    /**
     * A one-page A4 PDF of the cheque's photos, front above back, each as
     * large as its half of the page allows. Null while it has no photo.
     */
    public function photosPdf(): ?string
    {
        $images = collect([$this->front_image_path, $this->back_image_path])
            ->filter(fn (?string $path): bool => $path && Storage::disk(self::IMAGE_DISK)->exists($path))
            ->map(fn (string $path): ?array => self::jpegOf(Storage::disk(self::IMAGE_DISK)->get($path)))
            ->filter()
            ->values();

        if ($images->isEmpty()) {
            return null;
        }

        [$pageWidth, $pageHeight, $margin, $gap] = [595.28, 841.89, 36, 18];
        $slotWidth = $pageWidth - $margin * 2;
        $slotHeight = ($pageHeight - $margin * 2 - $gap * ($images->count() - 1)) / $images->count();
        $top = $pageHeight - $margin;
        $drawing = [];

        foreach ($images as $index => $image) {
            $scale = min($slotWidth / $image['width'], $slotHeight / $image['height']);
            $width = $image['width'] * $scale;
            $height = $image['height'] * $scale;
            $x = $margin + ($slotWidth - $width) / 2;
            $y = $top - ($slotHeight + $height) / 2;
            $top -= $slotHeight + $gap;
            $drawing[] = sprintf('q %.2F 0 0 %.2F %.2F %.2F cm /Im%d Do Q', $width, $height, $x, $y, $index + 1);
        }

        $content = implode("\n", $drawing);
        $xObjects = $images->keys()->map(fn (int $index): string => sprintf('/Im%d %d 0 R', $index + 1, $index + 5))->implode(' ');
        $objects = [
            1 => '<< /Type /Catalog /Pages 2 0 R >>',
            2 => '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            3 => "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {$pageWidth} {$pageHeight}] /Resources << /XObject << {$xObjects} >> >> /Contents 4 0 R >>",
            4 => '<< /Length '.strlen($content)." >>\nstream\n{$content}\nendstream",
        ];

        foreach ($images as $index => $image) {
            $objects[$index + 5] = "<< /Type /XObject /Subtype /Image /Width {$image['width']} /Height {$image['height']} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ".strlen($image['bytes'])." >>\nstream\n{$image['bytes']}\nendstream";
        }

        $pdf = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
        $offsets = [];

        foreach ($objects as $number => $body) {
            $offsets[$number] = strlen($pdf);
            $pdf .= "{$number} 0 obj\n{$body}\nendobj\n";
        }

        $xref = strlen($pdf);
        $pdf .= "xref\n0 ".(count($objects) + 1)."\n0000000000 65535 f \n";

        foreach ($offsets as $offset) {
            $pdf .= sprintf("%010d 00000 n \n", $offset);
        }

        return $pdf."trailer\n<< /Size ".(count($objects) + 1)." /Root 1 0 R >>\nstartxref\n{$xref}\n%%EOF\n";
    }

    /**
     * A photo redrawn as an RGB JPEG on white, with its size in pixels.
     *
     * @return array{bytes: string, width: int, height: int}|null
     */
    private static function jpegOf(string $contents): ?array
    {
        $source = @imagecreatefromstring($contents);

        if ($source === false) {
            return null;
        }

        $width = imagesx($source);
        $height = imagesy($source);
        $canvas = imagecreatetruecolor($width, $height);
        imagefill($canvas, 0, 0, imagecolorallocate($canvas, 255, 255, 255));
        imagecopy($canvas, $source, 0, 0, 0, 0, $width, $height);

        ob_start();
        imagejpeg($canvas, null, 90);
        $bytes = (string) ob_get_clean();

        return ['bytes' => $bytes, 'width' => $width, 'height' => $height];
    }

    /**
     * Delete a planned cheque that the schedule no longer has, with its photos.
     */
    public function discard(): void
    {
        Storage::disk(self::IMAGE_DISK)->delete(array_filter([$this->front_image_path, $this->back_image_path]));
        $this->delete();
    }

    /**
     * Take a received cheque to the bank.
     *
     * @throws ValidationException When the cheque cannot be deposited now.
     */
    public function deposit(CarbonInterface $on, ?ChequeStatus $as = null): void
    {
        $this->ensureAllowed('deposit');

        if ($this->chequeable instanceof Contract && $this->chequeable->status === 'draft') {
            throw ValidationException::withMessages(['action' => 'Activate the contract before depositing its cheques.']);
        }

        $this->forceFill(['status' => 'deposited', 'deposited_on' => $on, ...$this->named($as)])->save();
    }

    /**
     * Record that the money moved. A client's cheque becomes a cleared
     * Payment on the contract, applied to the invoice for the period it
     * covers (billing that period first if needed) and then to the oldest
     * unpaid invoices. A tenant's cheque becomes a receipt on their rental.
     *
     * @throws ValidationException When the cheque cannot clear now.
     */
    public function clear(CarbonInterface $on, ?ChequeStatus $as = null): void
    {
        $this->ensureAllowed('clear');

        DB::transaction(function () use ($on, $as) {
            $this->forceFill(['status' => 'cleared', 'cleared_on' => $on, ...$this->named($as)])->save();

            if ($this->direction !== 'received') {
                return;
            }

            if ($this->chequeable instanceof Contract) {
                $this->settleContract($this->chequeable, $on);
            } elseif ($this->chequeable instanceof RoomRental) {
                $this->chequeable->settleCheque($this, $on);
            }
        });
    }

    /**
     * Record that the cheque was returned unpaid; a client payment made from
     * it no longer counts towards its invoices, and a tenant's receipt from
     * it is voided.
     *
     * @throws ValidationException When the cheque cannot bounce now.
     */
    public function bounce(CarbonInterface $on, ?string $reason = null, ?ChequeStatus $as = null): void
    {
        $this->ensureAllowed('bounce');

        DB::transaction(function () use ($on, $reason, $as) {
            $this->forceFill(['status' => 'bounced', 'bounced_on' => $on, 'bounce_reason' => $reason, ...$this->named($as)])->save();
            $this->payment?->changeStatus('bounced');
            $this->rentalPayment?->void($on, 'The cheque bounced.');
        });
    }

    /**
     * Hand a received cheque back to the client uncashed, such as a
     * security deposit at the end of the contract.
     *
     * @throws ValidationException When the cheque is not in hand.
     */
    public function markReturned(CarbonInterface $on, ?string $note = null, ?ChequeStatus $as = null): void
    {
        $this->ensureAllowed('return');

        $this->forceFill(['status' => 'returned', 'handed_over_on' => $on, 'notes' => $this->appendNote($note), ...$this->named($as)])->save();
    }

    /**
     * @throws ValidationException When the cheque has already been presented.
     */
    public function cancel(?string $note = null, ?ChequeStatus $as = null): void
    {
        $this->ensureAllowed('cancel');

        $this->forceFill(['status' => 'cancelled', 'notes' => $this->appendNote($note), ...$this->named($as)])->save();
    }

    /**
     * A new cheque for the same place in the schedule, standing in for this
     * bounced one.
     *
     * @param  array<string, mixed>  $entry
     *
     * @throws ValidationException When the cheque has not bounced or is already replaced.
     */
    public function replaceWith(array $entry, ?User $by = null): Cheque
    {
        if (! $this->canBeReplaced()) {
            throw ValidationException::withMessages(['action' => 'Only a bounced cheque that has not been replaced yet can be replaced.']);
        }

        return DB::transaction(function () use ($entry, $by) {
            $replacement = $this->replicate([
                'cheque_number', 'bank_name', 'account_holder', 'front_image_path', 'back_image_path', 'status', 'cheque_status_id',
                'handed_over_on', 'deposited_on', 'cleared_on', 'bounced_on', 'bounce_reason', 'notes', 'recorded_by',
            ]);
            $replacement->forceFill(['status' => 'pending', 'replaces_id' => $this->id])->save();
            $replacement->applyEntry($entry, $by);

            return $replacement;
        });
    }

    /**
     * @throws ValidationException
     */
    private function ensureAllowed(string $action): void
    {
        if (! in_array($action, $this->allowedActions(), true)) {
            throw ValidationException::withMessages(['action' => "This cheque cannot be marked as {$this->actionWord($action)} while it is {$this->status}."]);
        }
    }

    /**
     * Put a client's cheque back to an earlier step: the payment or receipt
     * made from it undone when it was approved or bounced, and the dates of
     * the steps it leaves cleared. Its number, bank and photos are kept.
     */
    private function stepBack(string $stage, CarbonInterface $on, ?ChequeStatus $as): void
    {
        $this->undoMoney($on);

        $this->forceFill([
            'status' => $stage,
            'handed_over_on' => $stage === 'pending' ? null : ($this->handed_over_on ?? $on),
            'deposited_on' => $stage === 'deposited' ? ($this->deposited_on ?? $on) : null,
            'cleared_on' => null,
            'bounced_on' => null,
            'bounce_reason' => null,
            ...$this->named($as),
        ])->save();
    }

    /**
     * Undo what clearing the cheque recorded: the client payment is deleted
     * and taken off its invoices, and a tenant's receipt voided and let go
     * of the cheque, so clearing it later records them afresh.
     */
    private function undoMoney(CarbonInterface $on): void
    {
        $this->payment?->discard();

        if ($receipt = $this->rentalPayment) {
            $receipt->void($on, 'The cheque was marked unpaid.');
            $receipt->forceFill(['cheque_id' => null])->save();
        }

        $this->unsetRelation('payment')->unsetRelation('rentalPayment');
    }

    /**
     * Take the steps a cheque skipped before it is cleared or bounced:
     * handed over on `$on` when still expected, then for a client's cheque
     * deposited that day.
     *
     * @throws ValidationException When the cheque cannot be deposited, such as under a draft contract.
     */
    private function catchUp(CarbonInterface $on): void
    {
        if ($this->status === 'pending') {
            $this->forceFill(['status' => $this->heldStatus(), 'handed_over_on' => $on])->save();
        }

        if ($this->status === 'received') {
            $this->deposit($on);
        }
    }

    private function actionWord(string $action): string
    {
        return match ($action) {
            'deposit' => 'deposited',
            'clear' => 'cleared',
            'bounce' => 'bounced',
            'return' => 'returned',
            default => 'cancelled',
        };
    }

    /**
     * The chosen status to enter a stage in, set after the stage so it wins
     * over the stage's first.
     *
     * @return array{cheque_status_id?: int}
     */
    private function named(?ChequeStatus $status): array
    {
        return $status ? ['cheque_status_id' => $status->id] : [];
    }

    /**
     * Note in the history that the cheque moved to the status it is in now.
     */
    private function recordUpdate(?int $previousStatusId, CarbonInterface $on, ?string $note, ?User $by): void
    {
        $this->updates()->create([
            'cheque_status_id' => $this->cheque_status_id,
            'previous_status_id' => $previousStatusId,
            'changed_on' => $on,
            'note' => $note,
            'user_id' => $by?->id,
        ]);
    }

    private function appendNote(?string $note): ?string
    {
        return filled($note) ? trim(implode("\n", array_filter([$this->notes, $note]))) : $this->notes;
    }

    /**
     * Record the cheque's money as the client's payment towards the
     * contract: by the cheque itself once it clears, or by cash or a bank
     * transfer made instead of it.
     */
    private function settleContract(Contract $contract, CarbonInterface $on, string $method = 'cheque'): void
    {
        $contract->invoiceThrough($this->period_start ?? $this->cheque_date);

        $byCheque = $method === 'cheque';
        $payment = new Payment([
            'received_on' => $on,
            'amount' => $this->amount,
            'method' => $method,
            'status' => 'cleared',
            'reference' => $byCheque
                ? "Cheque {$this->sequence} · {$contract->contract_number}"
                : "Instead of cheque {$this->sequence}".($this->cheque_number ? " (no. {$this->cheque_number})" : '')." · {$contract->contract_number}",
            'cheque_number' => $byCheque ? $this->cheque_number : null,
            'cheque_date' => $byCheque ? $this->cheque_date : null,
            'bank_name' => $byCheque ? $this->bank_name : null,
        ]);
        // Tagged with the contract, so what the cheque pays beyond its open invoices is credit for the next ones.
        $payment->forceFill([
            'company_id' => $this->company_id,
            'client_id' => $contract->client_id,
            'contract_id' => $contract->id,
            'cheque_id' => $this->id,
            'payment_number' => Payment::nextNumber($this->company_id, $on),
        ])->save();

        $remaining = (float) $this->amount;
        $amounts = [];

        // The invoice for the cheque's own period first, then the others.
        $invoices = $contract->invoices()
            ->whereIn('status', ['issued', 'partially_paid'])
            ->orderByRaw('case when period_start = ? then 0 else 1 end', [($this->period_start ?? $this->cheque_date)->toDateString()])
            ->orderBy('period_start')
            ->orderBy('id')
            ->get();

        foreach ($invoices as $invoice) {
            if ($remaining <= 0) {
                break;
            }

            $share = min($remaining, round((float) $invoice->total - (float) $invoice->amount_paid, 2));

            if ($share > 0) {
                $amounts[$invoice->id] = $share;
                $remaining = round($remaining - $share, 2);
            }
        }

        $payment->allocate($amounts);
    }

    /**
     * @param  Builder<Cheque>  $query
     */
    #[Scope]
    protected function open(Builder $query): void
    {
        $query->whereIn('cheques.status', self::OPEN_STATUSES);
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * The company's name for where the cheque stands, one of the stage in `status`.
     *
     * @return BelongsTo<ChequeStatus, $this>
     */
    public function chequeStatus(): BelongsTo
    {
        return $this->belongsTo(ChequeStatus::class);
    }

    /**
     * The cheque's history of status changes.
     *
     * @return HasMany<ChequeUpdate, $this>
     */
    public function updates(): HasMany
    {
        return $this->hasMany(ChequeUpdate::class);
    }

    /**
     * The agreement the cheque pays under: a Contract, a HeadLease or a RoomRental.
     *
     * @return MorphTo<Model, $this>
     */
    public function chequeable(): MorphTo
    {
        return $this->morphTo();
    }

    /**
     * @return BelongsTo<Cheque, $this>
     */
    public function replaces(): BelongsTo
    {
        return $this->belongsTo(Cheque::class, 'replaces_id');
    }

    /**
     * @return HasOne<Cheque, $this>
     */
    public function replacement(): HasOne
    {
        return $this->hasOne(Cheque::class, 'replaces_id');
    }

    /**
     * Whether the cheque pays a client contract's rent, and so has an
     * invoice for its period.
     */
    public function hasContractInvoice(): bool
    {
        return $this->direction === 'received' && $this->purpose === 'rent' && $this->chequeable_type === (new Contract)->getMorphClass();
    }

    /**
     * The contract invoice this rent cheque pays: the one its money went to
     * once cleared, otherwise the invoice for its period, raised now when
     * the contract has not been invoiced that far yet. Null when there is
     * none and none can be raised (the contract is no longer active).
     */
    public function contractInvoice(): ?Invoice
    {
        $contract = $this->chequeable;

        if (! $contract instanceof Contract || ! $this->hasContractInvoice()) {
            return null;
        }

        $day = ($this->period_start ?? $this->cheque_date)->toDateString();

        $paid = $this->payment?->allocations()
            ->join('invoices', 'invoices.id', '=', 'payment_allocations.invoice_id')
            ->orderByRaw('case when invoices.period_start <= ? and invoices.period_end >= ? then 0 else 1 end', [$day, $day])
            ->orderBy('invoices.period_start')
            ->value('invoices.id');

        if ($paid !== null) {
            return Invoice::find($paid);
        }

        $find = fn (): ?Invoice => $contract->invoices()
            ->whereNot('status', 'void')
            ->whereDate('period_start', '<=', $day)
            ->whereDate('period_end', '>=', $day)
            ->orderBy('id')
            ->first();

        $invoice = $find();

        if ($invoice === null) {
            $contract->invoiceThrough(CarbonImmutable::parse($day));
            $invoice = $find();
        }

        return $invoice;
    }

    /**
     * The client payment made by clearing this cheque.
     *
     * @return HasOne<Payment, $this>
     */
    public function payment(): HasOne
    {
        return $this->hasOne(Payment::class);
    }

    /**
     * The tenant's receipt made by clearing this cheque, under a room rental.
     *
     * @return HasOne<RentalPayment, $this>
     */
    public function rentalPayment(): HasOne
    {
        return $this->hasOne(RentalPayment::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function recordedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }

    /**
     * Cheques under the camps' contracts, head leases, maintenance contracts and rentals.
     *
     * @param  Builder<static>  $query
     * @param  list<int>  $propertyIds
     */
    public function limitToCamps(Builder $query, array $propertyIds): void
    {
        $query->whereHasMorph('chequeable', [Contract::class, HeadLease::class, MaintenanceContract::class, RoomRental::class]);
    }

    /**
     * A cheque is reached through the agreement it is under.
     *
     * @param  list<int>  $propertyIds
     */
    public function isAtCamps(array $propertyIds): bool
    {
        return true;
    }
}
