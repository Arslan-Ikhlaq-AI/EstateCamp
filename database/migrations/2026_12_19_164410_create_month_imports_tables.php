<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // Each month put back into a company from its download, by a platform admin.
        Schema::create('month_imports', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('month', 7);
            $table->string('file_name')->nullable();
            $table->unsignedInteger('added')->default(0);
            $table->unsignedInteger('updated')->default(0);
            $table->unsignedInteger('files')->default(0);
            $table->timestamps();
        });

        // Which record here a backup's record became, so the next month's file finds it again.
        Schema::create('month_import_links', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->string('source', 64);
            $table->string('table_name', 64);
            $table->unsignedBigInteger('source_id');
            $table->unsignedBigInteger('local_id');

            $table->unique(['company_id', 'source', 'table_name', 'source_id']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('month_import_links');
        Schema::dropIfExists('month_imports');
    }
};
