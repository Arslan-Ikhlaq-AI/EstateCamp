<?php

namespace App\Http\Controllers;

use App\Http\Requests\RegionalOfficeRequest;
use App\Models\Company;
use App\Models\Property;
use App\Models\RegionalOffice;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The configuration pages for the company's regional offices and the
 * properties each looks after. Unlike the shared type lists, each company
 * keeps its own, so anyone the company lets manage them can.
 */
class RegionalOfficeController extends Controller
{
    /**
     * The fields an office is shown and edited with.
     *
     * @var list<string>
     */
    private const FIELDS = ['id', 'name', 'code', 'country_code', 'city', 'address', 'phone', 'email', 'is_active'];

    /**
     * List the offices with how many properties and staff each has.
     */
    public function index(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        return Inertia::render('Configuration/RegionalOffices', [
            'company' => $company?->only(['id', 'name']),
            'offices' => $company
                ? $company->regionalOffices()
                    ->withCount([
                        'properties',
                        'staffMembers as staff_count' => fn ($query) => $query->current(),
                        'staffMembers as ever_count' => fn ($query) => $query->withTrashed(),
                    ])
                    ->with(['properties' => fn ($query) => $query->orderBy('name')->select(['id', 'name', 'regional_office_id'])])
                    ->orderBy('name')
                    ->get()
                    ->map(fn (RegionalOffice $office) => [
                        ...$office->only(self::FIELDS),
                        'propertyCount' => $office->properties_count,
                        'properties' => $office->properties->map->only(['id', 'name']),
                        'staffCount' => $office->staff_count,
                        'inUse' => $office->ever_count > 0,
                    ])
                : [],
            'propertyCount' => $company?->properties()->count() ?? 0,
        ]);
    }

    /**
     * The page for adding an office.
     */
    public function create(Request $request): Response
    {
        return $this->form($this->currentCompany($request), null);
    }

    /**
     * The page for changing an office.
     */
    public function edit(Request $request, RegionalOffice $regionalOffice): Response
    {
        $this->ensureSameCompany($request, $regionalOffice);

        return $this->form($this->currentCompany($request), $regionalOffice);
    }

    /**
     * Add a regional office with the properties it looks after.
     */
    public function store(RegionalOfficeRequest $request): RedirectResponse
    {
        $office = $this->currentCompany($request)->regionalOffices()->create($request->safe()->except('property_ids'));
        $this->placeProperties($office, $request->validated('property_ids', []));

        return to_route('configuration.regional-offices')->with('success', "{$office->name} was added.");
    }

    /**
     * Save changes to a regional office, and its properties when sent.
     */
    public function update(RegionalOfficeRequest $request, RegionalOffice $regionalOffice): RedirectResponse
    {
        $regionalOffice->update($request->safe()->except('property_ids'));

        if ($request->has('property_ids')) {
            $this->placeProperties($regionalOffice, $request->validated('property_ids', []));
        }

        return to_route('configuration.regional-offices')->with('success', "{$regionalOffice->name} was updated.");
    }

    /**
     * Delete an office nobody works or has worked at; one in use can be switched
     * off instead. Its properties are left without an office.
     *
     * @throws ValidationException When staff are or were placed at the office.
     */
    public function destroy(Request $request, RegionalOffice $regionalOffice): RedirectResponse
    {
        $this->ensureSameCompany($request, $regionalOffice);

        if ($regionalOffice->staffMembers()->withTrashed()->exists()) {
            throw ValidationException::withMessages([
                'office' => "Staff are placed at {$regionalOffice->name}, so it cannot be deleted. Switch it off to stop it being offered.",
            ]);
        }

        $regionalOffice->delete();

        return back()->with('success', "{$regionalOffice->name} was deleted.");
    }

    /**
     * The add or edit page: the office (null when adding), the places to pick
     * from, and the company's properties with the office each is under now.
     */
    private function form(Company $company, ?RegionalOffice $office): Response
    {
        return Inertia::render('Configuration/RegionalOfficeForm', [
            'office' => $office ? [...$office->only(self::FIELDS), 'property_ids' => $office->properties()->pluck('id')] : null,
            'defaultCountry' => $company->country_code,
            'countries' => array_column(CompanyOnboardingController::countries(), 'code'),
            'places' => $company->knownPlaces(),
            'properties' => $company->properties()
                ->with('regionalOffice:id,name')
                ->orderBy('name')
                ->get(['id', 'name', 'code', 'city', 'regional_office_id'])
                ->map(fn (Property $property) => [...$property->only(['id', 'name', 'code', 'city']), 'office' => $property->regionalOffice?->only(['id', 'name'])]),
        ]);
    }

    /**
     * Put `$propertyIds` under `$office`, moving them from any other office,
     * and take the office off the properties no longer ticked.
     *
     * @param  list<int>  $propertyIds
     */
    private function placeProperties(RegionalOffice $office, array $propertyIds): void
    {
        $properties = fn () => Property::query()->where('company_id', $office->company_id);

        $properties()->where('regional_office_id', $office->id)->whereNotIn('id', $propertyIds)->update(['regional_office_id' => null]);
        $properties()->whereIn('id', $propertyIds)->update(['regional_office_id' => $office->id]);
    }
}
