<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * The built-in status of a cheque taken from the client is called
     * Collected, against Not collected for one still expected.
     */
    public function up(): void
    {
        DB::table('cheque_statuses')
            ->whereNull('company_id')
            ->where('slug', 'created')
            ->update(['name' => 'Collected', 'description' => 'Collected from the client, with its number, bank and photos recorded.', 'updated_at' => now()]);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        DB::table('cheque_statuses')
            ->whereNull('company_id')
            ->where('slug', 'created')
            ->update(['name' => 'Created', 'description' => 'Received from the client, with its number and bank recorded.', 'updated_at' => now()]);
    }
};
