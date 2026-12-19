<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Chats the user pinned, answers they rated, the forms ECScout filled
     * in for them to check, and the AI the platform admin chose.
     */
    public function up(): void
    {
        Schema::table('agent_conversations', fn (Blueprint $table) => $table->timestamp('pinned_at')->nullable());
        Schema::table('agent_conversation_messages', fn (Blueprint $table) => $table->string('rating', 10)->nullable());

        Schema::create('assistant_drafts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('kind', 20);
            $table->json('details');
            $table->timestamps();
        });

        // One row: what it leaves empty is as .env says.
        Schema::create('assistant_settings', function (Blueprint $table) {
            $table->id();
            $table->string('provider', 40)->nullable();
            $table->string('model', 80)->nullable();
            $table->string('backup_provider', 40)->nullable();
            $table->unsignedInteger('monthly_questions')->nullable();
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('assistant_settings');
        Schema::dropIfExists('assistant_drafts');
        Schema::table('agent_conversation_messages', fn (Blueprint $table) => $table->dropColumn('rating'));
        Schema::table('agent_conversations', fn (Blueprint $table) => $table->dropColumn('pinned_at'));
    }
};
