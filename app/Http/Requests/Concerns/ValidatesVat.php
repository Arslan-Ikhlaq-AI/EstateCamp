<?php

namespace App\Http\Requests\Concerns;

use Closure;
use Illuminate\Validation\Rule;

/**
 * The optional VAT on a form: none, a percentage of the money or an exact
 * amount. Agreements take it for each of their years, with the day it was
 * received or paid (`vat_years`), and can say it is charged on top of the
 * rent; a single income or commission takes one `vat_amount`, under a
 * prefix when it shares its form with an agreement.
 */
trait ValidatesVat
{
    /**
     * VAT on money received or paid once.
     *
     * @return array<string, array<mixed>>
     */
    protected function vatRules(string $prefix = ''): array
    {
        return [
            "{$prefix}vat_type" => ['nullable', Rule::in(['none', 'percentage', 'amount'])],
            "{$prefix}vat_percentage" => [Rule::requiredIf($this->input("{$prefix}vat_type") === 'percentage'), 'nullable', 'numeric', 'gt:0', 'max:100'],
            "{$prefix}vat_amount" => [Rule::requiredIf($this->input("{$prefix}vat_type") === 'amount'), 'nullable', 'numeric', 'gt:0', 'max:100000000'],
        ];
    }

    /**
     * VAT for each year of an agreement.
     *
     * @return array<string, array<mixed>>
     */
    protected function yearlyVatRules(bool $canBeOnTop = false): array
    {
        return [
            'vat_type' => ['nullable', Rule::in(['none', 'percentage', 'amount', ...($canBeOnTop ? ['on_top'] : [])]), function (string $attribute, mixed $value, Closure $fail): void {
                $hasAmount = array_filter((array) $this->input('vat_years'), fn (mixed $year) => is_array($year) && (float) ($year['amount'] ?? 0) > 0) !== [];

                if ($value === 'amount' && ! $hasAmount) {
                    $fail('Enter the VAT amount, or choose no VAT.');
                }
            }],
            'vat_percentage' => [Rule::requiredIf($this->input('vat_type') === 'percentage'), 'nullable', 'numeric', 'gt:0', 'max:100'],
            'vat_years' => ['nullable', 'array', 'max:100'],
            'vat_years.*.amount' => ['nullable', 'numeric', 'min:0', 'max:100000000'],
            'vat_years.*.settled_on' => ['nullable', 'date', 'before_or_equal:'.$this->vatToday()],
        ];
    }

    /**
     * The VAT on single money as HasVat::syncVat() takes it.
     *
     * @return array{basis: ?string, rate: mixed, years: list<array{amount: mixed}>, field: string}
     */
    public function vatTerms(string $prefix = ''): array
    {
        return [
            'basis' => $this->validated("{$prefix}vat_type"),
            'rate' => $this->validated("{$prefix}vat_percentage"),
            'years' => [['amount' => $this->validated("{$prefix}vat_amount")]],
            'field' => "{$prefix}vat_amount",
        ];
    }

    /**
     * The VAT of an agreement's years as HasVat::syncVat() takes it.
     *
     * @return array{basis: ?string, rate: mixed, years: list<array{amount?: mixed, settled_on?: mixed}>}
     */
    public function yearlyVatTerms(): array
    {
        return [
            'basis' => $this->validated('vat_type'),
            'rate' => $this->validated('vat_percentage'),
            'years' => array_values($this->validated('vat_years') ?? []),
        ];
    }

    /**
     * @return array<string, string>
     */
    protected function vatAttributes(): array
    {
        return [
            'vat_type' => 'VAT',
            'vat_percentage' => 'VAT percentage',
            'vat_amount' => 'VAT amount',
            'commission_vat_type' => 'commission VAT',
            'commission_vat_percentage' => 'commission VAT percentage',
            'commission_vat_amount' => 'commission VAT amount',
            'vat_years.*.amount' => 'VAT amount',
            'vat_years.*.settled_on' => 'VAT date',
        ];
    }

    /**
     * Today where the company is.
     */
    private function vatToday(): string
    {
        return ($this->user()?->company?->localNow() ?? now())->toDateString();
    }
}
