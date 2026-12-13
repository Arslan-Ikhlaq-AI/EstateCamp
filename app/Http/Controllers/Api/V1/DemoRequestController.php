<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\StoreDemoRequestRequest;
use App\Http\Resources\DemoRequestResource;
use App\Models\DemoRequest;
use Illuminate\Http\JsonResponse;

/**
 * Where the EstateCamp website sends the demo requests people fill in, for
 * platform admins to follow up (see Admin\DemoRequestController).
 */
class DemoRequestController extends Controller
{
    /**
     * Save a demo request from the website.
     */
    public function store(StoreDemoRequestRequest $request): JsonResponse
    {
        $demoRequest = DemoRequest::create($request->validated());

        return (new DemoRequestResource($demoRequest))->response()->setStatusCode(201);
    }
}
