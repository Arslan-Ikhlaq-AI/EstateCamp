<?php

namespace App\Mcp\Tools;

use App\Models\AssistantDraft;
use App\Models\Company;
use App\Models\Quotation;
use App\Models\QuotationType;
use App\Models\User;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\JsonSchema\Types\Type;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Mcp\Request;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;

#[Name('quotation_prepare')]
#[Description('Fill in a new quotation from one of the company\'s own types, for the user to check, save and send. Nothing is saved or sent. Leave `type` out to be told the types there are and the blanks each one has. Prepare again with everything to change something.')]
class QuotationPrepare extends CompanyTool
{
    /**
     * Blanks the quotation fills in by itself: its number, its date, who
     * wrote it and who it is for (see resources/js/lib/quotation-html.js).
     */
    private const READY_BLANKS = [
        'quotation_number', 'quotation_no', 'reference', 'date', 'quotation_date', 'today', 'prepared_by',
        'client_name', 'customer_name', 'landlord_name', 'recipient_name',
        'client_phone', 'customer_phone', 'landlord_phone', 'recipient_phone',
        'client_email', 'customer_email', 'landlord_email', 'recipient_email',
    ];

    protected array $permissions = ['quotations.create'];

    /**
     * @return array<string, Type>
     */
    public function schema(JsonSchema $schema): array
    {
        return [
            'type' => $schema->string()->description('The name of the type of quotation.'),
            'name' => $schema->string()->description('A short name to find the quotation by, such as "20 rooms for Al Noor".'),
            'recipient_kind' => $schema->string()->enum(Quotation::RECIPIENT_KINDS)->description('Whether it is for a landlord or for a company that rents.'),
            'recipient_name' => $schema->string()->description('Who it is for. Someone on file is found by their exact name.'),
            'recipient_phone' => $schema->string()->description('Only when the user gave it.'),
            'recipient_email' => $schema->string()->description('Only when the user gave it.'),
            'blanks' => $schema->array()->items($schema->object([
                'blank' => $schema->string()->required(),
                'value' => $schema->string()->required(),
            ]))->description('What goes in the blanks of the type, as the user gave it.'),
        ];
    }

    protected function answer(Company $company, User $user, Request $request): array
    {
        $type = $this->type($company, trim((string) $request->string('type')));
        $name = Str::limit(trim((string) $request->string('recipient_name')), 160, '');
        $kind = $request->get('recipient_kind') === 'landlord' ? 'landlord' : 'company';

        if ($name === '') {
            throw ValidationException::withMessages(['recipient_name' => 'Ask who the quotation is for.']);
        }

        $onFile = ($kind === 'landlord' ? $company->landlords() : $company->clients()->where('client_type', 'company'))
            ->get(['id', 'name', 'phone', 'email'])
            ->first(fn ($person) => Str::lower(trim($person->name)) === Str::lower($name));
        $asked = self::blanksOf($type);
        $given = $this->given($request);
        $unknown = $given->keys()->diff($asked);

        if ($unknown->isNotEmpty()) {
            throw ValidationException::withMessages(['blanks' => "\"{$type->name}\" has no blank called {$unknown->join(', ')}. Its blanks are: {$asked->join(', ')}."]);
        }

        $title = Str::limit(trim((string) $request->string('name')) ?: "{$type->name} for {$name}", 160, '');
        $missing = $asked->diff($given->keys())->values();
        $draft = AssistantDraft::prepare($user, 'quotation', [
            'quotation_type_id' => $type->id,
            'name' => $title,
            'recipient_kind' => $kind,
            'recipient_name' => $onFile->name ?? $name,
            'recipient_phone' => Str::limit(trim((string) $request->string('recipient_phone')), 30, '') ?: $onFile?->phone,
            'recipient_email' => Str::limit(trim((string) $request->string('recipient_email')), 255, '') ?: $onFile?->email,
            'blanks' => $given->all(),
        ], [
            'title' => $title,
            'for' => $onFile->name ?? $name,
            'fields' => [
                ['key' => 'type', 'value' => $type->name],
                ...$given->map(fn (string $value, string $blank) => ['label' => self::label($blank), 'value' => $value])->values()->all(),
            ],
            'missing' => $missing->map(self::label(...))->all(),
        ]);

        return [
            'draft_id' => $draft->id,
            'saved' => false,
            'next' => 'The user opens it from the card, checks it and saves it.',
            'type' => $type->name,
            'for' => $onFile->name ?? $name,
            'isOnFile' => $onFile !== null,
            'stillEmpty' => $missing->all(),
        ];
    }

    /**
     * The type called `$name`. Without one, the types and their blanks are told instead.
     *
     * @throws ValidationException
     */
    private function type(Company $company, string $name): QuotationType
    {
        $types = $company->quotationTypes()->orderBy('name')->get();

        if ($types->isEmpty()) {
            throw ValidationException::withMessages(['type' => 'The company has no types of quotation yet. One is added on the Quotation types page, at '.route('quotation-types.index', absolute: false).'.']);
        }

        $named = $types->filter(fn (QuotationType $type) => Str::lower($type->name) === Str::lower($name));
        $matches = $named->isNotEmpty() || $name === '' ? $named : $types->filter(fn (QuotationType $type) => Str::contains($type->name, $name, ignoreCase: true));

        if ($matches->count() === 1) {
            return $matches->first();
        }

        $list = $types->map(fn (QuotationType $type) => "\"{$type->name}\" (blanks: ".(self::blanksOf($type)->join(', ') ?: 'none').')')->join('; ');

        throw ValidationException::withMessages(['type' => "Choose one of the types: {$list}."]);
    }

    /**
     * The blanks of `$type` someone has to fill in, in the order they come.
     *
     * @return Collection<int, string>
     */
    private static function blanksOf(QuotationType $type): Collection
    {
        $text = html_entity_decode(strip_tags((string) preg_replace('/<(style|script|title)\b.*?<\/\1>/is', '', $type->template_html)));
        preg_match_all('/\{\{\s*([\p{L}][\p{L}\p{N}_ -]{0,48}?)\s*\}\}/u', $text, $found);

        return collect($found[1])->map(self::key(...))->unique()->diff(self::READY_BLANKS)->values();
    }

    /**
     * What was given for the blanks, by blank. An empty value is left out.
     *
     * @return Collection<string, string>
     */
    private function given(Request $request): Collection
    {
        return collect($request->get('blanks') ?? [])
            ->filter(fn (mixed $blank) => is_array($blank) && is_string($blank['blank'] ?? null) && is_scalar($blank['value'] ?? null))
            ->mapWithKeys(fn (array $blank) => [self::key($blank['blank']) => Str::limit(trim((string) $blank['value']), 1000, '')])
            ->filter(fn (string $value, string $blank) => $value !== '' && ! in_array($blank, self::READY_BLANKS, true));
    }

    private static function key(string $name): string
    {
        return (string) preg_replace('/[\s-]+/', '_', Str::lower(trim($name, " \t\n{}")));
    }

    private static function label(string $blank): string
    {
        return Str::ucfirst(str_replace('_', ' ', $blank));
    }
}
