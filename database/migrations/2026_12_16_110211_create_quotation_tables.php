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
     * Quotations: the types a company makes, each with its HTML template;
     * the quotations written from them, as drafts or sent; and every time
     * one was sent, with the page and PDF exactly as they went out. The
     * check constraints are PostgreSQL-only.
     */
    public function up(): void
    {
        Schema::create('quotation_types', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->string('description')->nullable();
            $table->longText('template_html');
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['company_id', 'name']);
        });

        Schema::create('quotations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('quotation_type_id')->constrained();
            $table->string('quotation_number', 30);
            $table->string('name', 160);
            $table->string('status', 20)->default('draft');
            $table->string('recipient_kind', 20)->default('company');
            $table->foreignId('landlord_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('client_id')->nullable()->constrained()->nullOnDelete();
            $table->string('recipient_name', 160)->nullable();
            $table->string('recipient_phone', 30)->nullable();
            $table->string('recipient_email')->nullable();
            $table->longText('content_html');
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('last_sent_at')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->unique(['company_id', 'quotation_number']);
            $table->index(['company_id', 'status', 'updated_at']);
        });

        Schema::create('quotation_sends', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained()->cascadeOnDelete();
            $table->foreignId('quotation_id')->constrained()->cascadeOnDelete();
            $table->foreignId('sent_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('token', 64)->unique();
            $table->string('name', 160);
            $table->string('recipient_kind', 20);
            $table->string('recipient_name', 160);
            $table->string('recipient_phone', 30)->nullable();
            $table->string('recipient_email')->nullable();
            $table->boolean('by_whatsapp')->default(false);
            $table->boolean('by_email')->default(false);
            $table->text('message')->nullable();
            $table->longText('snapshot_html');
            $table->string('pdf_path');
            $table->unsignedSmallInteger('pages')->default(1);
            $table->unsignedInteger('open_count')->default(0);
            $table->timestamp('first_opened_at')->nullable();
            $table->timestamp('last_opened_at')->nullable();
            $table->timestamps();

            $table->index(['company_id', 'created_at']);
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                "alter table quotations
                add constraint quotations_status_check check (status in ('draft', 'sent')),
                add constraint quotations_recipient_kind_check check (recipient_kind in ('landlord', 'company'))"
            );
            DB::statement(
                "alter table quotation_sends
                add constraint quotation_sends_recipient_kind_check check (recipient_kind in ('landlord', 'company')),
                add constraint quotation_sends_channel_check check (by_whatsapp or by_email)"
            );
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('quotation_sends');
        Schema::dropIfExists('quotations');
        Schema::dropIfExists('quotation_types');
    }
};
