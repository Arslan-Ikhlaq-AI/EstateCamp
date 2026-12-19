<?php

namespace App\Models;

use Database\Factories\WhatsappAccountFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * A company's own WhatsApp number, connected through Meta's WhatsApp Cloud
 * API so its quotations go into the customer's chat by themselves, as a
 * PDF, from that number. The company gives the number's id, its WhatsApp
 * Business Account's id, an access token (kept encrypted and never sent
 * back to the browser) and the name of a message template Meta approved:
 * WhatsApp only lets a business write first with an approved template, and
 * this one must carry a document, the PDF. The template's text may have up
 * to two blanks, which get the customer's name and the quotation's number.
 * Meta charges the company for each message.
 */
#[Fillable(['phone_number_id', 'business_account_id', 'access_token', 'template_name', 'template_language'])]
#[Hidden(['access_token'])]
class WhatsappAccount extends Model
{
    /** @use HasFactory<WhatsappAccountFactory> */
    use HasFactory;

    /**
     * The most blanks a template's text may have: the customer's name, then the quotation's number.
     */
    public const MAX_VARIABLES = 2;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'access_token' => 'encrypted',
            'template_variables' => 'array',
            'verified_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<Company, $this>
     */
    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    /**
     * Ask Meta whether the number, the token and the template are good, and
     * keep what it answers: the number as people see it, the business's
     * verified name, and the template's language and blanks. The account is
     * not saved here.
     *
     * @throws ValidationException When Meta refuses the token or an id, or the template cannot carry a quotation.
     */
    public function verify(): void
    {
        try {
            $number = $this->client()->get($this->phone_number_id, ['fields' => 'display_phone_number,verified_name'])->throw()->json();
        } catch (Throwable $exception) {
            throw ValidationException::withMessages(['phone_number_id' => 'WhatsApp did not accept the phone number ID or the access token: '.self::reason($exception)]);
        }

        try {
            $templates = collect($this->client()->get("{$this->business_account_id}/message_templates", [
                'name' => $this->template_name,
                'fields' => 'name,language,status,parameter_format,components',
                'limit' => 100,
            ])->throw()->json('data', []))->where('name', $this->template_name)->values();
        } catch (Throwable $exception) {
            throw ValidationException::withMessages(['business_account_id' => 'WhatsApp did not accept the business account ID: '.self::reason($exception)]);
        }

        $template = $this->chooseTemplate($templates);
        $components = collect($template['components'] ?? [])->keyBy(fn (array $component) => strtoupper($component['type'] ?? ''));

        if (strtoupper($components->get('HEADER')['format'] ?? '') !== 'DOCUMENT') {
            throw ValidationException::withMessages(['template_name' => 'This template has no document at the top. Make its header a Document, so the PDF can be sent with it.']);
        }

        preg_match_all('/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/', $components->get('BODY')['text'] ?? '', $blanks);
        $variables = array_values(array_unique($blanks[1]));

        if (count($variables) > self::MAX_VARIABLES) {
            throw ValidationException::withMessages(['template_name' => 'This template has '.count($variables).' blanks. Use at most two: the customer’s name, then the quotation number.']);
        }

        $this->forceFill([
            'template_language' => $template['language'],
            'template_variables' => $variables,
            'display_phone_number' => $number['display_phone_number'] ?? null,
            'verified_name' => $number['verified_name'] ?? null,
            'verified_at' => now(),
        ]);
    }

    /**
     * Send a PDF into the chat with `$to` (digits, with the country code),
     * under the company's template, whose blanks get `$values` in order.
     * The PDF is given to WhatsApp first, then the message names it.
     *
     * @param  list<string>  $values
     * @return string The id WhatsApp gave the message.
     *
     * @throws RequestException When WhatsApp refuses the PDF or the message.
     * @throws ConnectionException When WhatsApp cannot be reached.
     */
    public function sendDocument(string $to, string $contents, string $fileName, array $values): string
    {
        $mediaId = $this->client()
            ->attach('file', $contents, $fileName, ['Content-Type' => 'application/pdf'])
            ->post("{$this->phone_number_id}/media", ['messaging_product' => 'whatsapp', 'type' => 'application/pdf'])
            ->throw()
            ->json('id');

        $components = [
            ['type' => 'header', 'parameters' => [['type' => 'document', 'document' => ['id' => $mediaId, 'filename' => $fileName]]]],
        ];

        if ($this->template_variables !== []) {
            $components[] = ['type' => 'body', 'parameters' => collect($this->template_variables)->values()->map(fn (string $name, int $position): array => [
                'type' => 'text',
                // A blank with a name of its own is filled by that name, a numbered one by its place.
                ...(ctype_digit($name) ? [] : ['parameter_name' => $name]),
                // WhatsApp refuses an empty blank, and one holding a line break.
                'text' => trim((string) preg_replace('/\s+/', ' ', $values[$position] ?? '')) ?: '-',
            ])->all()];
        }

        return (string) $this->client()->post("{$this->phone_number_id}/messages", [
            'messaging_product' => 'whatsapp',
            'recipient_type' => 'individual',
            'to' => $to,
            'type' => 'template',
            'template' => ['name' => $this->template_name, 'language' => ['code' => $this->template_language], 'components' => $components],
        ])->throw()->json('messages.0.id');
    }

    /**
     * Why WhatsApp refused, in its own words when it gave any.
     */
    public static function reason(Throwable $exception): string
    {
        if ($exception instanceof RequestException) {
            $error = $exception->response->json('error', []);

            return (string) ($error['error_user_msg'] ?? $error['error_data']['details'] ?? $error['message'] ?? "WhatsApp answered {$exception->response->status()}.");
        }

        return 'WhatsApp could not be reached. Try again in a moment.';
    }

    /**
     * The approved template to use among those of the company with the
     * chosen name: the one in the language asked for, or the only one.
     *
     * @param  Collection<int, array<string, mixed>>  $templates
     * @return array<string, mixed>
     *
     * @throws ValidationException When none is approved, or several are and no language was chosen.
     */
    private function chooseTemplate(Collection $templates): array
    {
        if ($templates->isEmpty()) {
            throw ValidationException::withMessages(['template_name' => "There is no template named “{$this->template_name}” on this WhatsApp Business Account."]);
        }

        $approved = $templates->filter(fn (array $template) => strtoupper($template['status'] ?? '') === 'APPROVED')->values();

        if ($approved->isEmpty()) {
            throw ValidationException::withMessages(['template_name' => 'Meta has not approved this template yet (it is '.strtolower($templates->first()['status'] ?? 'pending').'). Try again once it is approved.']);
        }

        if (filled($this->template_language)) {
            return $approved->firstWhere('language', $this->template_language)
                ?? throw ValidationException::withMessages(['template_language' => 'This template is not approved in that language. It is approved in: '.$approved->pluck('language')->join(', ').'.']);
        }

        if ($approved->count() > 1) {
            throw ValidationException::withMessages(['template_language' => 'This template is in several languages ('.$approved->pluck('language')->join(', ').'). Write the one to send.']);
        }

        return $approved->first();
    }

    /**
     * Requests to Meta's Graph API, signed with the company's token.
     */
    private function client(): PendingRequest
    {
        return Http::baseUrl(rtrim(config('services.whatsapp.graph_url'), '/').'/'.config('services.whatsapp.graph_version'))
            ->withToken($this->access_token)
            ->acceptJson()
            ->timeout(30);
    }
}
