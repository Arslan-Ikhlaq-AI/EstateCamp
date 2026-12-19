<?php

namespace App\Models;

use Carbon\CarbonInterface;
use Database\Factories\ContractNoticeFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * An email telling a client that their contract is about to finish and
 * asking whether they want to continue or terminate it, or, without
 * `recipient_email`, only the link, which staff send themselves. They answer from
 * the link carrying `token`, without signing in, once. The answer is only
 * what the client wants: the contract itself is renewed or terminated by
 * the company. A notice is about the contract ending on `ends_on`, so it
 * no longer counts once that date is changed.
 */
#[Fillable(['recipient_email'])]
class ContractNotice extends Model
{
    /** @use HasFactory<ContractNoticeFactory> */
    use HasFactory;

    public const ANSWERS = ['continue', 'terminate'];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'ends_on' => 'date',
            'answered_at' => 'datetime',
        ];
    }

    /**
     * A link nobody can guess, for the client to answer with.
     */
    public static function newToken(): string
    {
        return Str::random(40);
    }

    /**
     * The page the client answers on; with `$answer`, opened on that choice.
     */
    public function answerUrl(?string $answer = null): string
    {
        return route('contract-notices.show', array_filter(['token' => $this->token, 'answer' => $answer]));
    }

    /**
     * Where the notice stands: "sent", or "link" when only its link was
     * copied, until the client answers, then their answer.
     */
    public function status(): string
    {
        return $this->answer ?? ($this->recipient_email === null ? 'link' : 'sent');
    }

    /**
     * Whether the notice is about `$contract` as it now is: its end date has not been changed since.
     */
    public function isAbout(Contract $contract): bool
    {
        return $this->ends_on->isSameDay($contract->end_date);
    }

    /**
     * Whether this link leads on to `$latest`, a newer notice about the same
     * contract: when both went to the same address, or when this link was
     * given to the client by staff. An email to another address does not, as
     * that address may have been wrong.
     */
    public function leadsOnTo(self $latest): bool
    {
        return $this->answer === null
            && ! $latest->is($this)
            && ($this->recipient_email === null || strcasecmp((string) $latest->recipient_email, $this->recipient_email) === 0);
    }

    /**
     * The latest notice sent for the same contract, which may be this one.
     */
    public function latestOfContract(): self
    {
        return self::query()->where('contract_id', $this->contract_id)->latest('id')->firstOrFail();
    }

    /**
     * Whether the client can still answer: not answered yet, nothing newer
     * was sent, and the contract is still running to the same end date.
     */
    public function isOpen(): bool
    {
        $contract = $this->contractFromAnyCamp();

        return $this->answer === null
            && $contract?->status === 'active'
            && $contract->end_date->gte(today())
            && $this->isAbout($contract)
            && $this->latestOfContract()->is($this);
    }

    /**
     * Keep the client's answer, given on the link or, with `$recordedBy`,
     * written down by staff. Only the first one counts: false when there was
     * already an answer.
     */
    public function recordAnswer(string $answer, ?string $note = null, ?CarbonInterface $at = null, ?User $recordedBy = null): bool
    {
        $isFirst = DB::transaction(function () use ($answer, $note, $at, $recordedBy): bool {
            $notice = self::query()->whereKey($this->id)->lockForUpdate()->firstOrFail();

            if ($notice->answer !== null) {
                return false;
            }

            return $notice->forceFill(['answer' => $answer, 'answer_note' => $note, 'answered_at' => $at ?? now(), 'answered_by' => $recordedBy?->id])->save();
        });

        $this->refresh();

        return $isFirst;
    }

    /**
     * What the email and the answer page say about the contract. It is read
     * from every camp, as the client is told about the whole contract
     * whoever sends the email.
     *
     * @return array{number: string, client: ?string, properties: list<string>, units: list<string>, start: string, end: string, days_left: int, monthly_rent: string, before_vat: bool, people: int}
     */
    public function contractSummary(): array
    {
        $anyCamp = fn ($query) => $query->withoutGlobalScope('camps')->withTrashed();
        $contract = $this->contractFromAnyCamp();
        $contract->setRelation('lines', $contract->lines()
            ->withoutGlobalScope('camps')
            ->with(['property' => $anyCamp, 'room' => $anyCamp, 'apartment' => $anyCamp, 'shop' => $anyCamp])
            ->orderBy('id')
            ->get());
        $names = fn (string $type, string $relation, string $column, string $one, string $many): ?string => ($numbers = $contract->lines
            ->where('unit_type', $type)
            ->map(fn (ContractLine $line) => $line->{$relation}?->{$column})
            ->filter()
            ->unique()
            ->values())->isEmpty()
                ? null
                : ($numbers->count() === 1 ? $one : $many).' '.$numbers->take(8)->implode(', ').($numbers->count() > 8 ? ' and '.($numbers->count() - 8).' more' : '');
        $rent = $contract->monthlyValue();

        return [
            'number' => $contract->contract_number,
            'client' => $anyCamp($contract->client())->value('name'),
            'properties' => $contract->lines->map(fn (ContractLine $line) => $line->property?->name)->filter()->unique()->values()->all(),
            'units' => array_values(array_filter([
                $names('room', 'room', 'room_number', 'Room', 'Rooms'),
                $names('apartment', 'apartment', 'apartment_number', 'Apartment', 'Apartments'),
                $names('shop', 'shop', 'shop_number', 'Shop', 'Shops'),
            ])),
            'start' => $contract->start_date->format('j F Y'),
            'end' => $contract->end_date->format('j F Y'),
            'days_left' => max(0, (int) today()->diffInDays($contract->end_date, false)),
            'monthly_rent' => $contract->company->default_currency.' '.number_format($rent, fmod($rent, 1.0) === 0.0 ? 0 : 2),
            'before_vat' => $contract->lines->contains(fn (ContractLine $line) => (float) $line->vat_rate > 0),
            'people' => (int) $contract->people_count,
        ];
    }

    /**
     * The contract, also when the one looking does not look after its camp.
     */
    private function contractFromAnyCamp(): ?Contract
    {
        return $this->contract()->withoutGlobalScope('camps')->first();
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
     * Who sent it.
     *
     * @return BelongsTo<User, $this>
     */
    public function sender(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sent_by');
    }

    /**
     * Who wrote down the client's answer; none when the client gave it themselves.
     *
     * @return BelongsTo<User, $this>
     */
    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'answered_by');
    }
}
