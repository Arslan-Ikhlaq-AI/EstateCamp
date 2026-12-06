<?php

namespace App\Http\Controllers;

use App\Http\Requests\DepositRentRequest;
use App\Http\Requests\SettlementRequest;
use App\Models\Cheque;
use App\Models\Commission;
use App\Models\Deposit;
use App\Models\ExtraIncome;
use App\Models\Settlement;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Taking money out of a commission, a deposit or extra income, and taking a
 * settlement back. The route's `kind` says which of the three it is. A
 * deposit can also be kept for a reason or used for the last rent.
 */
class SettlementController extends Controller
{
    /**
     * Pay out part or all of what is left, or keep part of a deposit.
     */
    public function store(SettlementRequest $request): RedirectResponse
    {
        $record = $request->record();
        $settlement = $record->settle($request->details(), $request->user());
        $amount = number_format((float) $settlement->amount, 2);
        $number = $record->getAttribute($record::NUMBER_COLUMN);

        return back()->with('success', match (true) {
            $settlement->type === 'kept' => "{$amount} of {$number} was kept.",
            $record instanceof Deposit => "{$amount} of {$number} was given back.",
            default => "{$amount} of {$number} was settled.",
        });
    }

    /**
     * Use part or all of a deposit for the agreement's last rent.
     */
    public function useForRent(DepositRentRequest $request): RedirectResponse
    {
        $deposit = $request->record();
        $settlement = $deposit->useForRent($request->date('settled_on'), (float) $request->validated('amount'), $request->validated('notes'), $request->user());

        return back()->with('success', number_format((float) $settlement->amount, 2)." of {$deposit->deposit_number} went to the rent.");
    }

    /**
     * Take back a settlement entered by mistake.
     */
    public function destroy(Request $request): RedirectResponse
    {
        $record = $this->recordInRoute($request);

        $record->undoSettlement($record->settlements()->findOrFail($request->route('settlement')));

        return back()->with('success', "The settlement on {$record->getAttribute($record::NUMBER_COLUMN)} was taken back.");
    }

    /**
     * A photo proving money was paid out: the signed receipt, the transfer
     * screenshot or a cheque's front, or its back. Camp staff see it when
     * the record is at their camps or its agreement is one they can open.
     */
    public function proof(Request $request): StreamedResponse
    {
        $model = Settlement::KINDS[$request->route('kind')];
        $record = $model::query()->withoutGlobalScope('camps')->where('company_id', $request->user()->company_id)->findOrFail($request->route('record'));

        abort_unless($model::query()->whereKey($record->id)->exists() || (! $record instanceof ExtraIncome && $record->agreement()->exists()), 404);

        $path = $record->settlements()->findOrFail($request->route('settlement'))->{"{$request->route('side')}_image_path"};

        abort_unless($path && Storage::disk(Cheque::IMAGE_DISK)->exists($path), 404);

        return Storage::disk(Cheque::IMAGE_DISK)->response($path, null, ['Cache-Control' => 'private, max-age=3600']);
    }

    /**
     * The commission, deposit or extra income in the route, of the user's company.
     */
    private function recordInRoute(Request $request): Commission|Deposit|ExtraIncome
    {
        return Settlement::KINDS[$request->route('kind')]::query()
            ->where('company_id', $this->currentCompany($request)->id)
            ->findOrFail($request->route('record'));
    }
}
