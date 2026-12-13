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
     * People who asked for a demo on the EstateCamp website, which sends
     * them here through the API. They belong to the platform, not to a
     * company, and only platform admins see them. The check constraints
     * are PostgreSQL-only.
     */
    public function up(): void
    {
        Schema::create('demo_requests', function (Blueprint $table) {
            $table->id();
            $table->string('name', 120);
            $table->string('email', 190);
            $table->string('phone', 40);
            $table->string('company', 160);
            $table->string('rooms', 20);
            $table->text('message')->nullable();
            $table->string('status', 20)->default('new');
            $table->timestamp('contacted_at')->nullable();
            $table->timestamps();

            $table->index(['status', 'created_at']);
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                "alter table demo_requests
                add constraint demo_requests_rooms_check check (rooms in ('up_to_50', '51_to_200', '201_to_500', 'over_500')),
                add constraint demo_requests_status_check check (status in ('new', 'contacted', 'closed'))"
            );
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('demo_requests');
    }
};
