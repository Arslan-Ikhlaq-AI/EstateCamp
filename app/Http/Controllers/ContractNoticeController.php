<?php

namespace App\Http\Controllers;

use App\Http\Requests\ContractNoticeRecordRequest;
use App\Http\Requests\ContractNoticeRequest;
use App\Mail\ContractEndingMail;
use App\Models\Contract;
use App\Models\ContractNotice;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\ValidationException;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;

/**
 * Asking a client whose contract is about to finish whether they want to
 * continue or terminate it: by email, or with a link staff copy and send
 * themselves, such as on WhatsApp. Staff can also write down the answer of a
 * client who told them.
 */
class ContractNoticeController extends Controller
{
    /**
     * Email the client. It is sent while the user waits, so a wrong address
     * or a mail server that is down is known at once, and nothing is kept
     * then. A client without an email address gets this one.
     *
     * @throws ValidationException When the contract is not about to finish, or the email could not be sent.
     */
    public function store(ContractNoticeRequest $request, Contract $contract): RedirectResponse
    {
        $this->ensureFinishingSoon($contract);

        $email = $request->validated('email');

        try {
            DB::transaction(function () use ($request, $contract, $email): void {
                $notice = $this->createNotice($contract, $request->user(), $email);

                if (blank($contract->client?->email)) {
                    $contract->client?->update(['email' => $email]);
                }

                Mail::to($email)->send(new ContractEndingMail($notice));
            });
        } catch (TransportExceptionInterface $exception) {
            report($exception);

            throw ValidationException::withMessages(['email' => 'The email could not be sent. Check the address and try again.']);
        }

        return back()->with('success', "The email about contract {$contract->contract_number} was sent to {$email}.");
    }

    /**
     * Give the link the client answers on, for staff to send themselves.
     * It is the link of the last email or copy still about this end date,
     * so copying it again never closes one the client already has; the
     * first time, a notice without an email address is kept for it.
     *
     * @throws ValidationException When the contract is not about to finish.
     */
    public function link(Request $request, Contract $contract): JsonResponse
    {
        $this->ensureSameCompany($request, $contract);
        $this->ensureFinishingSoon($contract);

        return response()->json(['url' => $this->currentNotice($contract, $request->user())->answerUrl()]);
    }

    /**
     * Write down what the client wants, when they told staff instead of
     * answering on their link. It counts as their answer, so the link then
     * shows it; the contract itself is not changed.
     *
     * @throws ValidationException When the contract is not about to finish, or the client already answered.
     */
    public function answer(ContractNoticeRecordRequest $request, Contract $contract): RedirectResponse
    {
        $this->ensureFinishingSoon($contract);

        $answer = $request->validated('answer');
        $isRecorded = $this->currentNotice($contract, $request->user())
            ->recordAnswer($answer, $request->validated('note'), recordedBy: $request->user());

        if (! $isRecorded) {
            throw ValidationException::withMessages(['answer' => 'There is already an answer for this contract. Reload the page to see it.']);
        }

        return back()->with('success', "Contract {$contract->contract_number} is marked: the client wants to {$answer}.");
    }

    /**
     * The notice the client answers on: the last one still about this end
     * date, or a new one without an email address.
     */
    private function currentNotice(Contract $contract, User $user): ContractNotice
    {
        return DB::transaction(function () use ($contract, $user): ContractNotice {
            // Two people doing this at once get the same notice.
            Contract::query()->whereKey($contract->id)->lockForUpdate()->first();
            $latest = $contract->latestNotice()->first();

            return $latest?->isAbout($contract) ? $latest : $this->createNotice($contract, $user);
        });
    }

    /**
     * @throws ValidationException When the contract is not about to finish.
     */
    private function ensureFinishingSoon(Contract $contract): void
    {
        if (! $contract->isFinishingSoon()) {
            throw ValidationException::withMessages([
                'email' => 'This is for running contracts that finish within '.Contract::NOTICE_DAYS.' days and are not renewed yet.',
            ]);
        }
    }

    /**
     * Keep a new notice about the contract's end, without `$email` when only its link is given out.
     */
    private function createNotice(Contract $contract, User $sender, ?string $email = null): ContractNotice
    {
        $notice = $contract->notices()->make(['recipient_email' => $email]);
        $notice->forceFill([
            'company_id' => $contract->company_id,
            'sent_by' => $sender->id,
            'token' => ContractNotice::newToken(),
            'ends_on' => $contract->end_date,
        ])->save();

        return $notice;
    }

    /**
     * What ofContract() reads, to load with a list of contracts.
     *
     * @return list<string>
     */
    public static function relations(): array
    {
        return ['latestNotice.sender:id,name', 'latestNotice.recorder:id,name', 'renewal:id,renewed_from_id'];
    }

    /**
     * Whether the client can be asked about the contract's end, and where
     * the last email or copied link stands. One sent for another end date is left out.
     *
     * @return array{canSend: bool, email: ?string, latest: array<string, mixed>|null}
     */
    public static function ofContract(Contract $contract): array
    {
        $notice = $contract->latestNotice?->isAbout($contract) ? $contract->latestNotice : null;

        return [
            'canSend' => $contract->isFinishingSoon(),
            'email' => $contract->client?->email,
            'latest' => $notice ? [
                'status' => $notice->status(),
                'email' => $notice->recipient_email,
                'sentBy' => $notice->sender?->name,
                'sentAt' => $notice->created_at->toIso8601String(),
                'answeredAt' => $notice->answered_at?->toIso8601String(),
                'recordedBy' => $notice->recorder?->name,
                'note' => $notice->answer_note,
            ] : null,
        ];
    }
}
