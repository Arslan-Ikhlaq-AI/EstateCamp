<?php

namespace App\Http\Controllers;

use App\Http\Requests\PropertyIncomeRequest;
use App\Http\Requests\PropertyIncomeStatusRequest;
use App\Models\Company;
use App\Models\PropertyIncome;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Money a property earns besides rent that counts as revenue, such as
 * parking or laundry: added from the property's payments page and listed
 * there with the money coming in.
 */
class PropertyIncomeController extends Controller
{
    /**
     * Show the form for a new income, for the property it was opened from.
     */
    public function create(Request $request): Response
    {
        $company = $this->currentCompany($request);
        $property = $company->properties()->find($request->integer('property'));

        return Inertia::render('PropertyIncomes/Form', [
            'income' => null,
            'defaults' => ['property_id' => $property?->id],
            ...$this->formOptions($company),
        ]);
    }

    /**
     * Save a new income as received, and go back to the property's money coming in.
     */
    public function store(PropertyIncomeRequest $request): RedirectResponse
    {
        $company = $this->currentCompany($request);
        $property = $company->properties()->findOrFail($request->validated('property_id'));

        $income = DB::transaction(function () use ($request, $company, $property) {
            $income = new PropertyIncome($request->details());
            $income->forceFill([
                'company_id' => $company->id,
                'property_id' => $property->id,
                'income_number' => PropertyIncome::nextNumber($company->id),
                'status' => 'received',
                'created_by' => $request->user()->id,
            ])->save();
            $income->syncVat($request->vatTerms(), $request->user());
            $this->syncReceipt($income, $request);

            return $income;
        });

        return to_route('properties.payments', $property)->with('success', "{$income->income_number} was saved as received.");
    }

    /**
     * Show the form for correcting an income.
     */
    public function edit(Request $request, PropertyIncome $propertyIncome): Response
    {
        $this->ensureSameCompany($request, $propertyIncome);

        return Inertia::render('PropertyIncomes/Form', [
            'income' => [
                'id' => $propertyIncome->id,
                'number' => $propertyIncome->income_number,
                'status' => $propertyIncome->status,
                ...$propertyIncome->only(['property_id', 'type', 'title', 'received_from', 'method', 'reference', 'notes', 'receipt_name']),
                'amount' => (float) $propertyIncome->amount,
                'received_on' => $propertyIncome->received_on->toDateString(),
                'vat' => $propertyIncome->vatDetails(),
                'receipt_url' => self::receiptUrl($propertyIncome),
            ],
            'defaults' => null,
            ...$this->formOptions($propertyIncome->company),
        ]);
    }

    /**
     * Save corrections to an income. It stays at its own property, whatever
     * the form sends.
     */
    public function update(PropertyIncomeRequest $request, PropertyIncome $propertyIncome): RedirectResponse
    {
        $property = $propertyIncome->property;

        DB::transaction(function () use ($request, $propertyIncome) {
            $propertyIncome->fill($request->details());

            // Cash already handed over stays settled only while it is still cash.
            if ($propertyIncome->method !== 'cash') {
                $propertyIncome->forceFill(['handed_over_at' => null, 'handed_over_to' => null]);
            }

            $propertyIncome->save();
            $propertyIncome->syncVat($request->vatTerms(), $request->user());
            $this->syncReceipt($propertyIncome, $request);
        });

        return to_route('properties.payments', $property)->with('success', "{$propertyIncome->income_number} was updated.");
    }

    /**
     * Cancel an income, or count a cancelled one as received again.
     */
    public function changeStatus(PropertyIncomeStatusRequest $request, PropertyIncome $propertyIncome): RedirectResponse
    {
        $isCancelling = $request->validated('status') === 'cancelled';

        $isCancelling ? $propertyIncome->cancel() : $propertyIncome->restore();

        return back()->with('success', $propertyIncome->income_number.($isCancelling ? ' was cancelled.' : ' counts as received again.'));
    }

    /**
     * An income's receipt, for the company's own users only.
     */
    public function receipt(Request $request, PropertyIncome $propertyIncome): StreamedResponse
    {
        $this->ensureSameCompany($request, $propertyIncome);

        $path = $propertyIncome->receipt_path;

        abort_unless($path && Storage::disk(PropertyIncome::RECEIPT_DISK)->exists($path), 404);

        return Storage::disk(PropertyIncome::RECEIPT_DISK)->response($path, $propertyIncome->receipt_name, ['Cache-Control' => 'private, max-age=3600']);
    }

    /**
     * One income as the property's payments page lists it.
     *
     * @return array<string, mixed>
     */
    public static function details(PropertyIncome $income): array
    {
        return [
            'id' => $income->id,
            'number' => $income->income_number,
            'type' => $income->type,
            'title' => $income->title,
            'receivedFrom' => $income->received_from,
            'amount' => (float) $income->amount,
            'status' => $income->status,
            'date' => $income->received_on->toDateString(),
            'method' => $income->method,
            'reference' => $income->reference,
            'notes' => $income->notes,
            'receiptUrl' => self::receiptUrl($income),
            'awaitsHandover' => $income->awaitsHandover(),
            'handedOverOn' => $income->handed_over_at?->toDateString(),
            'handedOverTo' => $income->relationLoaded('handedOverTo') ? $income->handedOverTo?->name : null,
        ];
    }

    private static function receiptUrl(PropertyIncome $income): ?string
    {
        return $income->receipt_path ? route('property-incomes.receipt', [$income, 'v' => $income->updated_at?->timestamp]) : null;
    }

    /**
     * Replace or remove the receipt as the form asked.
     */
    private function syncReceipt(PropertyIncome $income, PropertyIncomeRequest $request): void
    {
        if ($request->boolean('remove_receipt')) {
            $income->removeReceipt();
        }

        if ($request->file('receipt') instanceof UploadedFile) {
            $income->storeReceipt($request->file('receipt'));
        }
    }

    /**
     * What the form offers: the company's properties, the types of income and how it can be paid.
     *
     * @return array<string, mixed>
     */
    private function formOptions(Company $company): array
    {
        return [
            'currency' => $company->default_currency,
            'properties' => $company->properties()->orderBy('name')->get(['id', 'name', 'code']),
            'methods' => PropertyIncome::METHODS,
            'types' => PropertyIncome::TYPES,
        ];
    }
}
