<?php

namespace App\Http\Requests;

use App\Models\Cheque;
use App\Models\ChequeStatus;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Several of the company's cheques chosen on the register, all moving to
 * one status on the same day. Cheques that cannot take that move are left
 * as they are.
 */
class ChequeBulkStatusRequest extends CompanyScopedRequest
{
    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'cheque_ids' => ['required', 'array', 'min:1', 'max:100'],
            'cheque_ids.*' => ['integer', 'distinct', $this->existsInCompany('cheques', softDeletes: false)],
            'cheque_status_id' => ['required', 'integer', Rule::exists('cheque_statuses', 'id')->where('is_active', true)],
            'date' => ['required', 'date', 'before_or_equal:'.$this->companyToday()],
            'reason' => ['nullable', 'string', 'max:255'],
            'note' => ['nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * A camp boss pays money out in cash only, so never marks an outgoing cheque paid out.
     *
     * @return array<int, callable>
     */
    public function after(): array
    {
        return [
            function (Validator $validator) {
                $status = ChequeStatus::query()->find($this->integer('cheque_status_id'));

                if ($status?->stage === 'cleared' && $this->user()->paysOutInCashOnly()
                    && Cheque::query()->where('company_id', $this->companyId())->whereKey((array) $this->input('cheque_ids'))->where('direction', 'issued')->exists()) {
                    $validator->errors()->add('cheque_status_id', 'A camp boss pays money out in cash only, so cannot mark a cheque paid out.');
                }
            },
        ];
    }

    public function newStatus(): ChequeStatus
    {
        return ChequeStatus::query()->findOrFail($this->validated('cheque_status_id'));
    }

    /**
     * The chosen cheques, oldest dated first.
     *
     * @return Collection<int, Cheque>
     */
    public function cheques(): Collection
    {
        return Cheque::query()
            ->where('company_id', $this->companyId())
            ->whereKey($this->validated('cheque_ids'))
            ->with(['chequeStatus', 'chequeable'])
            ->orderBy('cheque_date')
            ->orderBy('id')
            ->get();
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['cheque_ids' => 'cheques', 'cheque_status_id' => 'status'];
    }
}
