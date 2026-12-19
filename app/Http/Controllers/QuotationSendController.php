<?php

namespace App\Http\Controllers;

use App\Http\Requests\QuotationSendRequest;
use App\Mail\QuotationMail;
use App\Models\Quotation;
use App\Models\QuotationSend;
use App\Models\WhatsappAccount;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;
use Throwable;

/**
 * Sending a quotation and reading what was sent. Each send keeps the
 * quotation exactly as it went out (its page and its PDF), which is what
 * the history shows and what the customer opens from the link they got.
 */
class QuotationSendController extends Controller
{
    /**
     * Send a quotation: save it as it stands, keep that page and its PDF
     * as what went out, and email it when asked, with the quotation shown
     * in the email from the pictures of its pages. By WhatsApp, a company
     * that connected its own number has the PDF sent into the customer's
     * chat at once; for the others, the quotation page then offers a link
     * that opens the chat with the message and the PDF's link written, for
     * the user to press send.
     *
     * WhatsApp is tried first: when it refuses, or when the email cannot
     * be sent and nothing else went out, nothing is kept and the user is
     * told why. A message that already went on WhatsApp cannot be taken
     * back, so when the email fails after it, the send is kept as a
     * WhatsApp one and the user is told the email did not go.
     *
     * @throws ValidationException When nothing could be sent.
     */
    public function store(QuotationSendRequest $request, Quotation $quotation): RedirectResponse
    {
        $disk = Storage::disk(QuotationSend::DISK);
        $path = $request->file('pdf')->store(QuotationSend::FOLDER."/{$quotation->company_id}/sent", QuotationSend::DISK);
        $pageFolder = QuotationSend::pageImageFolder($path);

        foreach ($request->boolean('by_email') ? $request->file('page_images', []) : [] as $number => $image) {
            $image->storeAs($pageFolder, sprintf('page-%02d.jpg', $number + 1), QuotationSend::DISK);
        }

        $account = $request->boolean('by_whatsapp') ? $quotation->company->whatsappAccount : null;
        $emailFailure = null;

        try {
            $send = DB::transaction(function () use ($request, $quotation, $path, $pageFolder, $disk, $account, &$emailFailure): QuotationSend {
                $quotation->fill($request->quotationDetails())->forceFill(['status' => 'sent', 'last_sent_at' => now()])->save();

                $send = $quotation->sends()->make([
                    ...$request->safe()->only(['name', 'recipient_kind', 'recipient_name', 'by_whatsapp', 'by_email', 'message', 'pages']),
                    'recipient_phone' => $request->boolean('by_whatsapp') ? $request->validated('recipient_phone') : null,
                    'recipient_email' => $request->boolean('by_email') ? $request->validated('recipient_email') : null,
                    'snapshot_html' => $quotation->content_html,
                    'pdf_path' => $path,
                ]);
                $send->forceFill(['company_id' => $quotation->company_id, 'sent_by' => $request->user()->id, 'token' => QuotationSend::newToken()])->save();

                if ($account) {
                    $send->forceFill(['whatsapp_message_id' => $account->sendDocument(
                        QuotationSend::whatsappNumber($send->recipient_phone),
                        $disk->get($path),
                        $send->fileName(),
                        [$send->recipient_name, $quotation->quotation_number],
                    )])->save();
                }

                // Sent while the user waits, so a wrong address or a mail server that is down is known at once.
                if ($send->by_email) {
                    try {
                        Mail::to($send->recipient_email)->send(new QuotationMail($send));
                    } catch (TransportExceptionInterface $exception) {
                        if ($send->whatsapp_message_id === null) {
                            throw $exception;
                        }

                        report($exception);
                        $emailFailure = $send->recipient_email;
                        $disk->deleteDirectory($pageFolder);
                        $send->forceFill(['by_email' => false, 'recipient_email' => null])->save();
                    }
                }

                return $send;
            });
        } catch (RequestException|ConnectionException $exception) {
            $disk->delete($path);
            $disk->deleteDirectory($pageFolder);
            report($exception);

            throw ValidationException::withMessages(['recipient_phone' => 'WhatsApp did not send it, so nothing was sent: '.WhatsappAccount::reason($exception)]);
        } catch (TransportExceptionInterface $exception) {
            $disk->delete($path);
            $disk->deleteDirectory($pageFolder);
            report($exception);

            throw ValidationException::withMessages(['recipient_email' => 'The email could not be sent, so nothing was sent. Check the address and try again.']);
        } catch (Throwable $exception) {
            $disk->delete($path);
            $disk->deleteDirectory($pageFolder);

            throw $exception;
        }

        $response = to_route('quotations.show', ['quotation' => $quotation->id, 'sent' => $send->id])
            ->with('success', "{$quotation->quotation_number} was sent to {$send->recipient_name} and kept in the history.");

        return $emailFailure === null ? $response : $response->withErrors([
            'email' => "It went on WhatsApp, but the email to {$emailFailure} could not be sent. Check the address and send it again by email.",
        ]);
    }

    /**
     * The PDF as it went out, for the company's own users.
     */
    public function pdf(Request $request, QuotationSend $quotationSend): StreamedResponse
    {
        $this->ensureSameCompany($request, $quotationSend);

        return $this->file($quotationSend);
    }

    /**
     * The PDF for the customer, opened from the link they were sent
     * without signing in. Each opening is counted, except the look a chat
     * or mail app takes at a link to show a preview of it.
     */
    public function open(Request $request, string $token): StreamedResponse
    {
        $send = QuotationSend::query()->where('token', $token)->firstOrFail();

        if (! preg_match('/whatsapp|facebookexternalhit|bot\b|crawler|spider|preview|slack|telegram|skype/i', (string) $request->userAgent())) {
            $send->recordOpening();
        }

        return $this->file($send);
    }

    /**
     * A send as the history shows it.
     *
     * @return array<string, mixed>
     */
    public static function details(QuotationSend $send): array
    {
        return [
            'id' => $send->id,
            'quotationId' => $send->quotation_id,
            'number' => $send->quotation?->quotation_number,
            'name' => $send->name,
            'recipientKind' => $send->recipient_kind,
            'recipientName' => $send->recipient_name,
            'recipientPhone' => $send->recipient_phone,
            'recipientEmail' => $send->recipient_email,
            'byWhatsapp' => $send->by_whatsapp,
            'byEmail' => $send->by_email,
            'message' => $send->message,
            'pages' => $send->pages,
            'sentBy' => $send->sender?->name,
            'sentAt' => $send->created_at?->toIso8601String(),
            'openCount' => $send->open_count,
            'lastOpenedAt' => $send->last_opened_at?->toIso8601String(),
            'pdfUrl' => route('quotations.sends.pdf', $send->id),
            'publicUrl' => $send->publicUrl(),
            'whatsappUrl' => $send->whatsappUrl(),
            // Whether WhatsApp itself delivered it, from the company's connected number.
            'whatsappSent' => $send->whatsapp_message_id !== null,
        ];
    }

    /**
     * The PDF's file, shown in the browser under the quotation's name.
     */
    private function file(QuotationSend $send): StreamedResponse
    {
        $disk = Storage::disk(QuotationSend::DISK);

        abort_unless($disk->exists($send->pdf_path), 404);

        return $disk->response($send->pdf_path, $send->fileName(), [
            'Content-Type' => 'application/pdf',
            'Cache-Control' => 'private, max-age=3600',
            'X-Content-Type-Options' => 'nosniff',
            'X-Robots-Tag' => 'noindex',
        ]);
    }
}
