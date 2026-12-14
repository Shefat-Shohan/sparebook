<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Which bills a payment settled, and how much of each. A cancelled payment's rows stay, and count for
        // nothing because the payment is no longer posted.
        Schema::create('payment_allocations', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained('businesses');
            $table->foreignUuid('payment_id')->constrained('documents');
            $table->foreignUuid('bill_id')->constrained('documents');
            $table->bigInteger('amount');
            $table->unsignedBigInteger('version');
            $table->timestamps();
            $table->index(['business_id', 'version']);
            $table->index(['business_id', 'bill_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payment_allocations');
    }
};
