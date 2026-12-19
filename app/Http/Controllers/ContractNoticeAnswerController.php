<?php

namespace App\Http\Controllers;

use App\Http\Requests\ContractNoticeAnswerRequest;
use App\Models\ContractNotice;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Where a client answers the email about their contract ending, without
 * signing in. The email's buttons only open this page on the choice: the
 * answer is kept once they confirm it here, so a mail program that looks
 * at every link in an email never answers for them.
 */
class ContractNoticeAnswerController extends Controller
{
    /**
     * Show the contract with the two choices, or the answer already given.
     * An older link the same client has leads on to the latest one.
     */
    public function show(Request $request, string $token): Response|RedirectResponse
    {
        $notice = $this->notice($token);
        $latest = $notice->latestOfContract();
        $choice = in_array($request->query('answer'), ContractNotice::ANSWERS, true) ? $request->query('answer') : null;

        if ($notice->leadsOnTo($latest)) {
            return redirect()->to($latest->answerUrl($choice));
        }

        $company = $notice->company;

        return Inertia::render('ContractNotices/Answer', [
            'token' => $notice->token,
            'choice' => $choice,
            'state' => $notice->answer !== null ? 'answered' : ($notice->isOpen() ? 'open' : 'closed'),
            'answer' => $notice->answer,
            'isRecordedByStaff' => $notice->answered_by !== null,
            'answeredOn' => $notice->answered_at?->setTimezone($company->timezone ?: config('app.timezone'))->format('j F Y'),
            'contract' => Arr::mapWithKeys($notice->contractSummary(), fn (mixed $value, string $key) => [str($key)->camel()->toString() => $value]),
            'company' => $company->only(['name', 'logo_url', 'phone', 'email']),
        ]);
    }

    /**
     * Keep the client's answer, and show it back to them.
     */
    public function store(ContractNoticeAnswerRequest $request, string $token): RedirectResponse
    {
        $notice = $this->notice($token);

        if ($notice->isOpen()) {
            $notice->recordAnswer($request->validated('answer'), $request->validated('note'));
        }

        return redirect()->to($notice->answerUrl());
    }

    /**
     * The notice the link is for, while its contract and company are still there.
     */
    private function notice(string $token): ContractNotice
    {
        $notice = ContractNotice::query()->where('token', $token)->firstOrFail();

        abort_unless($notice->company()->exists() && $notice->contract()->withoutGlobalScope('camps')->exists(), 404);

        return $notice;
    }
}
