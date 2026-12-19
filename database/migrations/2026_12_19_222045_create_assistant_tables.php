<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * What each company asks ECScout, for its monthly limit and what it
     * costs, and every tool used to answer, by ECScout or another app.
     */
    public function up(): void
    {
        Schema::table('companies', function (Blueprint $table) {
            // Null is the limit in config/assistant.php.
            $table->unsignedInteger('assistant_monthly_questions')->nullable();
        });

        Schema::table('agent_conversations', function (Blueprint $table) {
            $table->foreignId('company_id')->nullable()->constrained()->cascadeOnDelete();
        });

        Schema::create('assistant_questions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('provider', 40)->nullable();
            $table->string('model', 80)->nullable();
            $table->unsignedInteger('input_tokens')->default(0);
            $table->unsignedInteger('output_tokens')->default(0);
            $table->string('status', 20)->default('asked');
            $table->timestamps();

            $table->index(['company_id', 'created_at']);
        });

        Schema::create('assistant_tool_calls', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('tool', 60);
            $table->json('arguments');
            $table->string('outcome', 20);
            $table->unsignedInteger('duration_ms');
            $table->timestamps();

            $table->index(['company_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('assistant_tool_calls');
        Schema::dropIfExists('assistant_questions');
        Schema::table('agent_conversations', fn (Blueprint $table) => $table->dropConstrainedForeignId('company_id'));
        Schema::table('companies', fn (Blueprint $table) => $table->dropColumn('assistant_monthly_questions'));
    }
};
