<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Money paid towards one month's salary: when, how much, how it was paid,
 * a reference such as the transfer number, and an optional proof (a
 * screenshot, receipt or invoice). A salary can be paid in parts, so it can
 * have several. Paying a whole month at once gives every payout the same
 * proof file, kept once.
 *
 * `amount` is all the money paid, including any `bonus` given with it for
 * `bonus_reason`; the salary part is the amount less the bonus.
 */
class SalaryPayout extends Model
{
    public const PROOF_DISK = 'local';

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'paid_on' => 'date',
            'amount' => 'decimal:2',
            'bonus' => 'decimal:2',
        ];
    }

    /**
     * Keep an uploaded proof on the private disk, ready to attach to one
     * payout or to every payout of a month paid at once.
     *
     * @return array{path: string, name: string}
     */
    public static function storeProof(UploadedFile $file, int $companyId): array
    {
        return [
            'path' => $file->storeAs("salary-payouts/{$companyId}", 'proof-'.Str::random(16).'.'.($file->extension() ?: 'jpg'), self::PROOF_DISK),
            'name' => Str::limit($file->getClientOriginalName(), 250, ''),
        ];
    }

    /**
     * Delete the proof files at `$paths` that no payout uses any more.
     *
     * @param  iterable<?string>  $paths
     */
    public static function removeUnusedProofs(iterable $paths): void
    {
        foreach (collect($paths)->filter()->unique() as $path) {
            if (! self::query()->where('proof_path', $path)->exists()) {
                Storage::disk(self::PROOF_DISK)->delete($path);
            }
        }
    }

    /**
     * What of the payout went towards the salary itself, without the bonus.
     */
    public function salaryPart(): float
    {
        return max(0, round((float) $this->amount - (float) $this->bonus, 2));
    }

    /**
     * Where the proof opens, or null when there is none.
     */
    public function proofUrl(): ?string
    {
        return $this->proof_path ? route('payroll.proof', ['salaryPayment' => $this->salary_payment_id, 'salaryPayout' => $this->id]) : null;
    }

    /**
     * @return BelongsTo<SalaryPayment, $this>
     */
    public function salaryPayment(): BelongsTo
    {
        return $this->belongsTo(SalaryPayment::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function paidBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'paid_by');
    }
}
