<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * The team chat: each company's room and the conversations between two
     * of its users, what was said, and how far each person has read. A
     * conversation's `key` ("room", or the two users' ids) keeps it one of
     * a kind in its company. The check constraint is PostgreSQL-only.
     */
    public function up(): void
    {
        Schema::create('chat_conversations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->string('key', 50);
            $table->foreignId('user_one_id')->nullable()->index()->constrained('users')->cascadeOnDelete();
            $table->foreignId('user_two_id')->nullable()->index()->constrained('users')->cascadeOnDelete();
            $table->timestamps();

            $table->unique(['company_id', 'key']);
        });

        Schema::create('chat_messages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('chat_conversation_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->index()->constrained()->nullOnDelete();
            // Encrypted with the app's key, so it is longer than what was written.
            $table->text('body');
            $table->timestamps();

            $table->index(['chat_conversation_id', 'id']);
        });

        Schema::create('chat_reads', function (Blueprint $table) {
            $table->id();
            $table->foreignId('chat_conversation_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->index()->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('last_read_message_id')->default(0);
            $table->timestamps();

            $table->unique(['chat_conversation_id', 'user_id']);
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                "alter table chat_conversations
                add constraint chat_conversations_people_check check (
                    (key = 'room' and user_one_id is null and user_two_id is null)
                    or (key <> 'room' and user_one_id is not null and user_two_id is not null and user_one_id < user_two_id)
                )"
            );
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('chat_reads');
        Schema::dropIfExists('chat_messages');
        Schema::dropIfExists('chat_conversations');
    }
};
