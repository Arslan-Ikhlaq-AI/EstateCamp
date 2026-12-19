<?php

namespace App\Mcp\Tools;

use App\Http\Controllers\MaintenanceJobController;
use App\Models\Company;
use App\Models\MaintenanceJob;
use App\Models\MaintenanceStatus;
use App\Models\User;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\JsonSchema\Types\Type;
use Laravel\Mcp\Request;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('maintenance_search')]
#[Description('Maintenance jobs: the problem, where it is, how urgent, when it was reported, where it stands, who is fixing it and what it cost. Use it for open repairs or to look a job up.')]
#[IsReadOnly]
class MaintenanceSearch extends CompanyTool
{
    protected array $permissions = ['maintenance.view'];

    /**
     * @return array<string, Type>
     */
    public function schema(JsonSchema $schema): array
    {
        return [
            'search' => $schema->string()->description('Part of the problem, the job number or who is fixing it.'),
            'stage' => $schema->string()->enum(['unfinished', ...MaintenanceStatus::STAGES])->description('unfinished is open and in progress together.'),
            'priority' => $schema->string()->enum(MaintenanceJob::PRIORITIES),
            'property' => $schema->string()->description('The name or code of one property.'),
            'limit' => $schema->integer()->description('How many to list, 50 at most. The totals are always of all of them.'),
        ];
    }

    protected function answer(Company $company, User $user, Request $request): array
    {
        $search = $this->search($request);
        $stage = $request->get('stage');
        $stages = $stage === 'unfinished' ? ['open', 'in_progress'] : array_intersect(MaintenanceStatus::STAGES, [$stage]);
        $priority = $request->get('priority');
        $property = $this->property($company, $request->get('property'));

        $jobs = MaintenanceJob::query()
            ->where('maintenance_jobs.company_id', $company->id)
            ->where(fn (Builder $query) => $this->whereHolds($query, ['title', 'job_number', 'vendor_name'], $search))
            ->when($stages !== [], fn (Builder $query) => $query->whereHas('status', fn (Builder $statuses) => $statuses->whereIn('stage', $stages)))
            ->when(in_array($priority, MaintenanceJob::PRIORITIES, true), fn (Builder $query) => $query->where('priority', $priority))
            ->when($property, fn (Builder $query) => $query->where('property_id', $property->id))
            ->with(MaintenanceJobController::listRelations())
            ->orderByDesc('reported_on')
            ->orderByDesc('id')
            ->get();
        $listed = $jobs->take($this->limit($request));

        return [
            'currency' => $company->default_currency,
            'total' => $jobs->count(),
            'byStage' => $jobs->countBy(fn (MaintenanceJob $job) => $job->status->stage)->all(),
            'totalCost' => round((float) $jobs->sum('amount'), 2),
            'listed' => $listed->count(),
            'listedCost' => round((float) $listed->sum('amount'), 2),
            'jobs' => $listed->map(function (MaintenanceJob $job) {
                $details = MaintenanceJobController::summaryDetails($job);

                return [
                    'number' => $details['number'],
                    'problem' => $details['title'],
                    'category' => $details['category']['name'],
                    'priority' => $details['priority'],
                    'status' => $details['status']['name'],
                    'property' => $details['property']['name'] ?? null,
                    'unit' => $details['unit'] === null ? null : "{$details['unit']['type']} {$details['unit']['number']}",
                    'reportedOn' => $details['reportedOn'],
                    'completedOn' => $details['completedOn'],
                    'fixedBy' => $details['vendor'],
                    'cost' => $details['amount'],
                    'isPaid' => $details['isPaid'],
                    'page' => route('maintenance.show', $job, absolute: false),
                ];
            })->values()->all(),
        ];
    }
}
