<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('businesses', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('name');
            $table->string('kind')->default('retail'); // retail, wholesale, repair
            $table->string('phone', 20)->nullable()->index();
            $table->string('district')->nullable();
            $table->json('settings')->nullable();
            $table->string('plan')->default('free');
            $table->timestamps();
        });

        // One counter per business: locked and incremented by every write transaction (sync order).
        Schema::create('sync_counters', function (Blueprint $table) {
            $table->foreignUuid('business_id')->primary()->constrained('businesses');
            $table->unsignedBigInteger('counter')->default(0);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sync_counters');
        Schema::dropIfExists('businesses');
    }
};
