<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\DemoRequestStatusRequest;
use App\Models\DemoRequest;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Demo requests sent from the EstateCamp website (see
 * Api\V1\DemoRequestController). Platform admins read who asked and follow
 * each request up from new, to contacted, to closed.
 */
class DemoRequestController extends Controller
{
    /**
     * How many requests one page may show, as the list's page-size picker offers.
     *
     * @var list<int>
     */
    private const PAGE_SIZES = [10, 25, 50];

    /**
     * List the requests, newest first, with how many stand at each status.
     */
    public function index(Request $request): Response
    {
        $status = in_array($request->query('status'), DemoRequest::STATUSES, true) ? $request->query('status') : null;
        $perPage = in_array($request->integer('perPage'), self::PAGE_SIZES, true) ? $request->integer('perPage') : self::PAGE_SIZES[0];
        $counts = DemoRequest::query()->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status');

        return Inertia::render('Admin/DemoRequests', [
            'requests' => DemoRequest::query()
                ->when($status, fn ($query) => $query->where('status', $status))
                ->latest()
                ->latest('id')
                ->paginate($perPage)
                ->withQueryString()
                ->through(fn (DemoRequest $demoRequest) => [
                    ...$demoRequest->only(['id', 'name', 'email', 'phone', 'company', 'rooms', 'message', 'status']),
                    'received_on' => $demoRequest->created_at?->toDateString(),
                    'contacted_on' => $demoRequest->contacted_at?->toDateString(),
                ]),
            'counts' => [
                'all' => (int) $counts->sum(),
                ...collect(DemoRequest::STATUSES)->mapWithKeys(fn (string $key) => [$key => (int) ($counts[$key] ?? 0)]),
            ],
            'filters' => ['status' => $status ?? 'all', 'perPage' => $perPage],
        ]);
    }

    /**
     * Move a request to another status.
     */
    public function update(DemoRequestStatusRequest $request, DemoRequest $demoRequest): RedirectResponse
    {
        $demoRequest->moveTo($request->validated('status'));

        return back()->with('success', "{$demoRequest->name}’s request was saved.");
    }
}
