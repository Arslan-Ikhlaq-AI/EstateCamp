<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\FiltersByPeriod;
use App\Http\Controllers\Concerns\ListsRecords;
use App\Http\Controllers\Concerns\ReadsVat;
use App\Http\Requests\VatSettlementRequest;
use App\Models\Company;
use App\Models\VatEntry;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The VAT list: every contract, rental and lease year and every single
 * payment with VAT in it, coming in or going out to a landlord, how much it
 * is and the day it was received or paid.
 */
class VatController extends Controller
{
    use FiltersByPeriod, ListsRecords, ReadsVat;

    private const STANDINGS = ['settled', 'to_come'];

    /**
     * List the VAT up to today, latest first, then the years to come in the
     * order they begin. VAT that has yet to be received or paid is
     * placed on the day its year begins.
     */
    public function index(Request $request): Response
    {
        $company = Company::find($request->user()->company_id);

        if (! $company) {
            return Inertia::render('Vat/Index', ['company' => null]);
        }

        $period = $this->periodFilter($request);
        $properties = $company->properties()->orderBy('name')->get(['id', 'name', 'code']);
        $filters = [
            ...$this->listFilters($request, ['direction' => VatEntry::DIRECTIONS, 'kind' => array_keys(VatEntry::KINDS), 'standing' => self::STANDINGS]),
            'period' => $period['value'],
            'property' => (string) $properties->firstWhere('id', $request->integer('property'))?->id,
        ];
        $entries = fn (?string $except = null) => $this->filteredQuery($company, $filters, $period, $except);
        $toCome = $entries('standing')->whereNull('settled_on')->count();

        return Inertia::render('Vat/Index', [
            'company' => ['currency' => $company->default_currency],
            'filters' => $filters,
            'period' => $period,
            'facets' => [
                'direction' => $this->facetOptions(VatEntry::DIRECTIONS, $this->countBy($entries('direction'), 'direction')),
                'kind' => $this->facetOptions(array_keys(VatEntry::KINDS), $this->countBy($entries('kind'), 'source_type')),
                'standing' => $this->facetOptions(self::STANDINGS, collect(['settled' => $entries('standing')->count() - $toCome, 'to_come' => $toCome])),
            ],
            'properties' => $properties,
            'summary' => $this->vatFigures($entries()),
            'entries' => $entries()
                ->with(self::vatRelations())
                ->orderByRaw('case when counts_on < ? then 0 else 1 end', [today()->addDay()->toDateString()])
                ->orderByRaw('case when counts_on < ? then counts_on end desc', [today()->addDay()->toDateString()])
                ->orderBy('counts_on')
                ->orderByDesc('id')
                ->paginate($filters['perPage'])
                ->withQueryString()
                ->through(fn (VatEntry $entry) => self::vatDetails($entry)),
        ]);
    }

    /**
     * Say when a year's VAT was received or paid, or that it has yet to be.
     *
     * @throws ValidationException When the VAT is settled with the payment it is part of.
     */
    public function update(VatSettlementRequest $request, VatEntry $vatEntry): RedirectResponse
    {
        if (! $vatEntry->isYearly()) {
            throw ValidationException::withMessages(['settled_on' => 'This VAT came with its payment. Change the date on the payment itself.']);
        }

        $vatEntry->update(['settled_on' => $request->validated('settled_on')]);
        $done = $vatEntry->direction === 'in' ? 'received' : 'paid';

        return back()->with('success', $vatEntry->settled_on
            ? "VAT marked as {$done} on {$vatEntry->settled_on->format('j M Y')}."
            : "VAT marked as not {$done} yet.");
    }

    /**
     * @param  array<string, mixed>  $filters
     * @param  array{from: ?string, to: ?string}  $period
     * @return Builder<VatEntry>
     */
    private function filteredQuery(Company $company, array $filters, array $period, ?string $except = null): Builder
    {
        $chosen = fn (string $key) => $except === $key ? [] : $filters[$key];
        $standing = $chosen('standing');

        return $this->wherePeriod($this->searchVat($this->vatQuery($company, $filters['property'] === '' ? null : (int) $filters['property']), $filters['search']), 'counts_on', $period)
            ->when($chosen('direction') !== [], fn (Builder $query) => $query->whereIn('direction', $filters['direction']))
            ->when($chosen('kind') !== [], fn (Builder $query) => $query->whereIn('source_type', $filters['kind']))
            ->when($standing === ['settled'], fn (Builder $query) => $query->whereNotNull('settled_on'))
            ->when($standing === ['to_come'], fn (Builder $query) => $query->whereNull('settled_on'));
    }
}
