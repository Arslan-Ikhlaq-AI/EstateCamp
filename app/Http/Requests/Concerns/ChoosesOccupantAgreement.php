<?php

namespace App\Http\Requests\Concerns;

use App\Models\Contract;
use App\Models\Occupant;
use App\Models\RoomRental;
use Illuminate\Validation\Validator;

/**
 * The contract or short-term rental occupants are put on, chosen as
 * `agreement`: "contract:{id}" or "rental:{id}". It must be one of the
 * company's running ones, or the one the occupant being edited is on
 * already, even if that has ended since.
 */
trait ChoosesOccupantAgreement
{
    /**
     * The rules for `agreement`.
     *
     * @return list<string>
     */
    protected function agreementRules(bool $isRequired): array
    {
        return [$isRequired ? 'required' : 'nullable', 'string', 'regex:/^(contract|rental):\d+$/'];
    }

    /**
     * Refuse an agreement that is not the company's, or has ended or not been signed.
     */
    protected function checkAgreement(Validator $validator): void
    {
        if (! $validator->errors()->has('agreement') && $this->filled('agreement') && $this->agreement() === null) {
            $validator->errors()->add('agreement', 'Choose a running contract or short-term rental.');
        }
    }

    /**
     * The chosen contract or rental, or null for none.
     */
    public function agreement(): Contract|RoomRental|null
    {
        if (! $this->filled('agreement')) {
            return null;
        }

        [$kind, $id] = explode(':', (string) $this->input('agreement'));
        $current = $this->route('occupant');

        if ($current instanceof Occupant && $current->agreementValue() === $this->input('agreement')) {
            return $current->agreement();
        }

        return Occupant::placeableAgreements($this->companyId(), $kind)->find((int) $id);
    }
}
