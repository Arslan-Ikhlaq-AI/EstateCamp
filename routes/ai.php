<?php

use App\Http\Middleware\AllowAssistantKey;
use App\Mcp\Servers\EstateCampServer;
use Laravel\Mcp\Facades\Mcp;

/*
 * The company's MCP server, for AI apps outside EstateCamp: each request
 * brings a key made on ECScout's page ("Authorization: Bearer …"), and reads
 * only what its maker may see. ECScout itself uses the tools directly.
 */
Mcp::web('/mcp', EstateCampServer::class)
    ->middleware(['auth:sanctum', AllowAssistantKey::class, 'throttle:60,1'])
    ->name('mcp');
