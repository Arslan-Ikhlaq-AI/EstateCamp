<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('contract_notices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('contract_id')->constrained()->cascadeOnDelete();
            $table->foreignId('sent_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('token', 64)->unique();
            $table->string('recipient_email');
            $table->date('ends_on');
            $table->string('answer', 20)->nullable();
            $table->text('answer_note')->nullable();
            $table->timestamp('answered_at')->nullable();
            $table->timestamps();

            $table->index(['contract_id', 'id']);
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                "alter table contract_notices
                add constraint contract_notices_answer_check check (answer in ('continue', 'terminate')),
                add constraint contract_notices_answered_check check ((answer is null) = (answered_at is null))"
            );
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('contract_notices');
    }
};
