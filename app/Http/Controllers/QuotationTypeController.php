<?php

namespace App\Http\Controllers;

use App\Http\Requests\QuotationTypeRequest;
use App\Models\Company;
use App\Models\QuotationType;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The types of quotation a company sends and the template of each: the
 * HTML page a new quotation of that type starts from.
 */
class QuotationTypeController extends Controller
{
    /**
     * List the company's types, each with its template to show in small.
     */
    public function index(Request $request): Response
    {
        return Inertia::render('Quotations/Types/Index', [
            'types' => self::cards($this->currentCompany($request)),
        ]);
    }

    /**
     * The page for adding a type.
     */
    public function create(Request $request): Response
    {
        return $this->form($this->currentCompany($request), null);
    }

    /**
     * Add a type with its template.
     */
    public function store(QuotationTypeRequest $request): RedirectResponse
    {
        $type = $this->currentCompany($request)->quotationTypes()->make($request->validated());
        $type->forceFill(['created_by' => $request->user()->id])->save();

        return to_route('quotation-types.index')->with('success', "{$type->name} was added. You can now write quotations from it.");
    }

    /**
     * The page for changing a type and its template.
     */
    public function edit(Request $request, QuotationType $quotationType): Response
    {
        $this->ensureSameCompany($request, $quotationType);

        return $this->form($this->currentCompany($request), $quotationType);
    }

    /**
     * Save changes to a type. Quotations already written keep the template they started from.
     */
    public function update(QuotationTypeRequest $request, QuotationType $quotationType): RedirectResponse
    {
        $quotationType->update($request->validated());

        return to_route('quotation-types.index')->with('success', "{$quotationType->name} was updated.");
    }

    /**
     * Delete a type, so no new quotation is written from it. Those already written stay.
     */
    public function destroy(Request $request, QuotationType $quotationType): RedirectResponse
    {
        $this->ensureSameCompany($request, $quotationType);

        $quotationType->delete();

        return to_route('quotation-types.index')->with('success', "{$quotationType->name} was deleted. The quotations written from it are kept.");
    }

    /**
     * The company's types as the pages choosing one show them: the name,
     * what it is for, its template and how many quotations were written from it.
     *
     * @return list<array<string, mixed>>
     */
    public static function cards(Company $company): array
    {
        return $company->quotationTypes()
            ->withCount('quotations')
            ->orderBy('name')
            ->get()
            ->map(fn (QuotationType $type): array => [
                ...$type->only(['id', 'name', 'description']),
                'templateHtml' => $type->template_html,
                'quotationCount' => $type->quotations_count,
            ])
            ->all();
    }

    /**
     * The add or edit page: the type (null when adding), and the company's
     * name and currency for the ready-made template.
     */
    private function form(Company $company, ?QuotationType $type): Response
    {
        return Inertia::render('Quotations/Types/Form', [
            'type' => $type ? [...$type->only(['id', 'name', 'description']), 'templateHtml' => $type->template_html] : null,
            'company' => ['name' => $company->name, 'currency' => $company->default_currency],
        ]);
    }
}
