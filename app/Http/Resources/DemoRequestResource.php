<?php

namespace App\Http\Resources;

use App\Models\DemoRequest;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin DemoRequest
 */
class DemoRequestResource extends JsonResource
{
    /**
     * Transform the resource into an array.
     *
     * @return array{id: int, status: string, created_at: string|null}
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'status' => $this->status,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
