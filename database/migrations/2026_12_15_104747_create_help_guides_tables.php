<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * The help centre: a written guide for each page of the app, in English
     * and Arabic, and its files (the video and the printable document), each
     * with the link that opens it and where it is kept. They belong to the
     * platform, not to a company, and are filled by `php artisan help:sync`.
     */
    public function up(): void
    {
        Schema::create('help_guides', function (Blueprint $table) {
            $table->id();
            $table->string('key', 60)->unique();
            $table->string('section', 30);
            // Who may open it: a permission, or "any", "self" (staff) or "admin" (the platform's team).
            $table->string('access', 80)->default('any');
            // The route names it explains, with "*" for any part of a name.
            $table->json('routes');
            // Each of these holds its English and Arabic wording under "en" and "ar".
            $table->json('title');
            $table->json('menu')->nullable();
            $table->json('summary');
            $table->json('steps');
            $table->json('tips');
            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->timestamps();
        });

        Schema::create('help_files', function (Blueprint $table) {
            $table->id();
            $table->foreignId('help_guide_id')->constrained()->cascadeOnDelete();
            $table->string('kind', 20);
            $table->string('locale', 5);
            $table->string('link')->unique();
            $table->string('path');
            $table->string('poster_path')->nullable();
            $table->string('captions_path')->nullable();
            $table->unsignedInteger('duration_seconds')->nullable();
            // The second each of the guide's steps starts at in the video.
            $table->json('chapters')->nullable();
            $table->unsignedBigInteger('size');
            $table->timestamps();

            $table->unique(['help_guide_id', 'kind', 'locale']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('help_files');
        Schema::dropIfExists('help_guides');
    }
};
