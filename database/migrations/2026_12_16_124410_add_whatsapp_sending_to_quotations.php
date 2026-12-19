<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * Sending quotations through WhatsApp itself: the WhatsApp number each
     * company connects (its access token is kept encrypted), and on each
     * send the id WhatsApp gave the message when it went that way.
     */
    public function up(): void
    {
        Schema::create('whatsapp_accounts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('phone_number_id', 40);
            $table->string('business_account_id', 40);
            $table->text('access_token');
            $table->string('template_name', 512);
            $table->string('template_language', 20);
            $table->json('template_variables');
            $table->string('display_phone_number', 40)->nullable();
            $table->string('verified_name')->nullable();
            $table->timestamp('verified_at')->nullable();
            $table->timestamps();
        });

        Schema::table('quotation_sends', function (Blueprint $table) {
            $table->string('whatsapp_message_id')->nullable()->after('by_email');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('quotation_sends', function (Blueprint $table) {
            $table->dropColumn('whatsapp_message_id');
        });

        Schema::dropIfExists('whatsapp_accounts');
    }
};
