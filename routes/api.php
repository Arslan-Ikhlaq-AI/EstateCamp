<?php

use App\Http\Controllers\Api\V1\DemoRequestController;
use App\Http\Middleware\VerifyWebsiteToken;
use Illuminate\Support\Facades\Route;

/*
 * Server-to-server calls from the EstateCamp website, signed with the
 * shared token in config/services.php.
 */
Route::prefix('v1')->name('api.v1.')->middleware([VerifyWebsiteToken::class, 'throttle:60,1'])->group(function () {
    Route::post('demo-requests', [DemoRequestController::class, 'store'])->name('demo-requests.store');
});
