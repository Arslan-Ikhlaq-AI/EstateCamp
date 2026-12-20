<?php

use App\Http\Middleware\ActAsChosenCompany;
use App\Http\Middleware\AuthorizeByPermission;
use App\Http\Middleware\EndFormerStaffSessions;
use App\Http\Middleware\HandleInertiaRequests;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\AddLinkHeadersForPreloadedAssets;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withBroadcasting(__DIR__.'/../routes/channels.php', ['middleware' => ['web', 'auth', 'verified']])
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->web(append: [
            ActAsChosenCompany::class,
            EndFormerStaffSessions::class,
            HandleInertiaRequests::class,
            // Apache refuses a header line over 8 KB, which the full list passes on pages with many scripts.
            AddLinkHeadersForPreloadedAssets::using(30),
        ]);

        $middleware->alias(['permission' => AuthorizeByPermission::class]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
