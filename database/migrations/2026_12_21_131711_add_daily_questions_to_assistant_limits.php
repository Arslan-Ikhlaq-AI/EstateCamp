<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * How many questions a company may ask ECScout in a day, beside its
     * monthly limit. Null is everyone's limit, then the one in config/assistant.php.
     */
    public function up(): void
    {
        Schema::table('companies', fn (Blueprint $table) => $table->unsignedInteger('assistant_daily_questions')->nullable());
        Schema::table('assistant_settings', fn (Blueprint $table) => $table->unsignedInteger('daily_questions')->nullable());
    }

    public function down(): void
    {
        Schema::table('assistant_settings', fn (Blueprint $table) => $table->dropColumn('daily_questions'));
        Schema::table('companies', fn (Blueprint $table) => $table->dropColumn('assistant_daily_questions'));
    }
};
