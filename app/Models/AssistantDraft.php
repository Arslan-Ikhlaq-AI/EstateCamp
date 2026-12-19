<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;

/**
 * A form ECScout filled in for a user: a new quotation or client contract.
 * It is no record of the company's. Opening it shows the app's own form
 * with these details written in, and only the user's Save there makes the
 * quotation or contract, checked like any other.
 *
 * `details` has `form`, what is written into the form, and `card`, how the
 * chat shows it.
 */
#[Fillable(['company_id', 'user_id', 'kind', 'details'])]
class AssistantDraft extends Model
{
    use HasUuids;

    public const KINDS = ['quotation', 'contract'];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['details' => 'array'];
    }

    /**
     * Keep a form filled in for `$user`.
     *
     * @param  array<string, mixed>  $form
     * @param  array{title: string, for: string, fields: list<array{key?: string, label?: string, value: string}>, missing: list<string>}  $card
     */
    public static function prepare(User $user, string $kind, array $form, array $card): self
    {
        return self::create(['company_id' => $user->company_id, 'user_id' => $user->id, 'kind' => $kind, 'details' => ['form' => $form, 'card' => $card]]);
    }

    /**
     * What to write into the form being opened, when its address names a
     * draft (`?draft=`) of the user's own; null otherwise.
     *
     * @return array<string, mixed>|null
     */
    public static function formFor(Request $request, string $kind): ?array
    {
        $id = $request->query('draft');

        if (! is_string($id) || ! str($id)->isUuid()) {
            return null;
        }

        return self::query()
            ->whereKey($id)
            ->where('kind', $kind)
            ->where('company_id', $request->user()->company_id)
            ->where('user_id', $request->user()->id)
            ->first()
            ?->details['form'];
    }

    /**
     * The page that opens the form with these details in it.
     */
    public function page(): string
    {
        return $this->kind === 'quotation'
            ? route('quotations.create', ['type' => $this->details['form']['quotation_type_id'], 'draft' => $this->id], absolute: false)
            : route('contracts.create', ['draft' => $this->id], absolute: false);
    }

    /**
     * The draft as the chat shows it.
     *
     * @return array<string, mixed>
     */
    public function card(): array
    {
        return [...$this->details['card'], 'id' => $this->id, 'kind' => $this->kind, 'page' => $this->page()];
    }
}
