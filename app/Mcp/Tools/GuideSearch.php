<?php

namespace App\Mcp\Tools;

use App\Models\Company;
use App\Models\HelpGuide;
use App\Models\User;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\JsonSchema\Types\Type;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;
use Laravel\Mcp\Request;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('guide_search')]
#[Description('How to do something in EstateCamp: the written guide to each page the user may open, step by step, with where it is in the menu. Use it for any "how do I" or "where is" question, and answer from its steps only.')]
#[IsReadOnly]
class GuideSearch extends CompanyTool
{
    private const GUIDES = 3;

    /**
     * Words that are in most questions and say nothing about the page.
     */
    private const COMMON_WORDS = ['how', 'can', 'the', 'and', 'for', 'what', 'where', 'this', 'that', 'with', 'from', 'does', 'you', 'our', 'use', 'كيف', 'اين', 'أين', 'هل', 'من', 'في', 'على', 'الى', 'إلى', 'ما'];

    /**
     * @return array<string, Type>
     */
    public function schema(JsonSchema $schema): array
    {
        return [
            'search' => $schema->string()->description('A few words for what the user wants to do, such as "add landlord", in the language of `language`.')->required(),
            'language' => $schema->string()->enum(['en', 'ar'])->description('The language the user writes in. Left out, it is English.'),
        ];
    }

    protected function answer(Company $company, User $user, Request $request): array
    {
        $language = $request->get('language') === 'ar' ? 'ar' : 'en';
        $words = collect(preg_split('/[^\p{L}\p{N}]+/u', Str::lower($this->search($request)), flags: PREG_SPLIT_NO_EMPTY))
            ->reject(fn (string $word) => mb_strlen($word) < 3 || in_array($word, self::COMMON_WORDS, true))
            // "adding landlords" also finds "Add a landlord".
            ->map(fn (string $word) => $language === 'en' ? preg_replace('/(ing|es|s)$/', '', $word) : $word)
            ->unique();

        $guides = HelpGuide::query()->orderBy('sort_order')->get()->filter(fn (HelpGuide $guide) => $guide->isFor($user));
        $found = $this->bestMatches($guides, $words, $language);

        return [
            'found' => $found->count(),
            'guides' => $found->map(fn (HelpGuide $guide) => [
                'title' => $guide->title[$language] ?? null,
                'menu' => $guide->menu[$language] ?? null,
                'summary' => $guide->summary[$language] ?? null,
                'steps' => collect($guide->steps)->map(fn (array $step) => trim(($step['title'][$language] ?? '').': '.($step['text'][$language] ?? ''), ': '))->all(),
                'tips' => collect($guide->tips)->pluck($language)->filter()->values()->all(),
                'page' => route('help.show', $guide, absolute: false),
            ])->values()->all(),
            // With nothing found, the titles let the AI search again in the guides' own words.
            'otherGuides' => $found->isEmpty() ? $guides->map(fn (HelpGuide $guide) => $guide->title[$language] ?? null)->filter()->values()->all() : [],
        ];
    }

    /**
     * The guides that answer best: a word in a guide's title counts the
     * most, and one few guides have ("landlord") more than one many do ("add").
     *
     * @param  Collection<int, HelpGuide>  $guides
     * @param  Collection<int, string>  $words
     * @return Collection<int, HelpGuide>
     */
    private function bestMatches(Collection $guides, Collection $words, string $language): Collection
    {
        $scores = [];

        foreach ($words as $word) {
            $found = $guides->mapWithKeys(fn (HelpGuide $guide) => [$guide->id => $this->score($guide, $word, $language)])->filter();

            foreach ($found as $id => $score) {
                $scores[$id] = ($scores[$id] ?? 0) + $score * log(1 + $guides->count() / $found->count());
            }
        }

        return collect($scores)->sortDesc()->take(self::GUIDES)->keys()->map(fn (int $id) => $guides->firstWhere('id', $id));
    }

    private function score(HelpGuide $guide, string $word, string $language): int
    {
        $title = Str::lower(($guide->title[$language] ?? '').' '.str_replace('-', ' ', $guide->key));
        $summary = Str::lower(implode(' ', [...(array) ($guide->menu[$language] ?? []), $guide->summary[$language] ?? '']));
        $steps = Str::lower(collect($guide->steps)->map(fn (array $step) => ($step['title'][$language] ?? '').' '.($step['text'][$language] ?? ''))->join(' '));

        return (str_contains($title, $word) ? 6 : 0) + (str_contains($summary, $word) ? 3 : 0) + (str_contains($steps, $word) ? 1 : 0);
    }
}
