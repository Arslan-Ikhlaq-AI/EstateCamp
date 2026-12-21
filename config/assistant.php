<?php

/*
|--------------------------------------------------------------------------
| ECScout, the company's AI assistant
|--------------------------------------------------------------------------
|
| Which AI answers is AI_PROVIDER in the .env file (gemini, anthropic or
| openai), with that provider's key and, if wanted, its model. The platform
| admin can choose another on the AI settings page, which then counts (see
| App\Models\AssistantSetting). Nothing else changes: every provider is
| given the same instructions and the same tools (see App\Ai\Agents\EcScout
| and App\Mcp\Servers\EstateCampServer).
|
*/

return [

    // The AIs to choose from on the AI settings page. Their keys are in .env only.
    'providers' => [
        'gemini' => ['name' => 'Google Gemini', 'key_name' => 'GEMINI_API_KEY', 'models' => ['gemini-flash-lite-latest', 'gemini-flash-latest']],
        'anthropic' => ['name' => 'Claude (Anthropic)', 'key_name' => 'ANTHROPIC_API_KEY', 'models' => ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']],
        'openai' => ['name' => 'ChatGPT (OpenAI)', 'key_name' => 'OPENAI_API_KEY', 'models' => ['gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6-luna']],
    ],

    // Answers when the main provider is busy or out of credit. Leave it empty for none.
    'backup_provider' => env('AI_BACKUP_PROVIDER') ?: null,

    // Questions a company may ask in a day, all its users together, unless it was given its own limit.
    'daily_questions' => (int) env('ASSISTANT_DAILY_QUESTIONS', 10),

    // Questions a company may ask in a calendar month, unless it was given its own limit.
    'monthly_questions' => (int) env('ASSISTANT_MONTHLY_QUESTIONS', 500),

    // Questions one user may ask in a minute.
    'questions_per_minute' => 10,

    // How long a key for another AI app works, in days.
    'key_days' => 365,

];
