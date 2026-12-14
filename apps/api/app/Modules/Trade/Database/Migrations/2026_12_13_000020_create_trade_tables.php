<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained('businesses');
            $table->string('name');
            $table->string('code')->nullable();
            $table->string('unit')->default('pc');
            $table->bigInteger('cost')->default(0); // poisha
            $table->bigInteger('price')->default(0); // retail price, poisha
            $table->unsignedBigInteger('version');
            $table->timestamps();
            $table->softDeletes(); // tombstone for sync
            $table->index(['business_id', 'version']);
        });

        Schema::create('parties', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained('businesses');
            $table->string('name');
            $table->string('phone_e164', 20)->nullable();
            $table->string('kind')->default('customer');
            $table->bigInteger('balance')->default(0); // cached; positive = party owes us
            $table->unsignedBigInteger('version');
            $table->timestamps();
            $table->softDeletes();
            $table->index(['business_id', 'version']);
        });

        Schema::create('accounts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained('businesses');
            $table->string('kind'); // cash, receivable, sales, cost_of_goods, stock
            $table->string('name');
            $table->unique(['business_id', 'kind']);
        });

        Schema::create('documents', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained('businesses');
            $table->string('type'); // sale, payment_in
            $table->string('series');
            $table->unsignedInteger('number');
            $table->foreignUuid('party_id')->nullable()->constrained('parties');
            $table->date('doc_date');
            $table->bigInteger('subtotal')->default(0);
            $table->bigInteger('discount')->default(0);
            $table->bigInteger('total');
            $table->bigInteger('paid')->default(0);
            $table->string('status')->default('posted');
            $table->unsignedInteger('revision')->default(1);
            $table->unsignedBigInteger('version');
            $table->timestamps();
            $table->unique(['business_id', 'series', 'number']);
            $table->index(['business_id', 'version']);
            $table->index(['business_id', 'party_id', 'doc_date']);
        });

        Schema::create('document_lines', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('business_id')->constrained('businesses');
            $table->foreignUuid('document_id')->constrained('documents');
            $table->foreignUuid('item_id')->constrained('items');
            $table->bigInteger('qty_milli');
            $table->bigInteger('rate');
            $table->bigInteger('discount')->default(0);
            $table->bigInteger('amount');
            $table->bigInteger('unit_cost'); // fixed at the moment of sale
            $table->unsignedBigInteger('version');
            $table->timestamps();
            $table->index(['business_id', 'version']);
        });

        Schema::create('ledger_entries', function (Blueprint $table) {
            $table->id();
            $table->foreignUuid('business_id')->constrained('businesses');
            $table->foreignUuid('document_id')->constrained('documents');
            $table->foreignUuid('account_id')->constrained('accounts');
            $table->foreignUuid('party_id')->nullable()->constrained('parties');
            $table->bigInteger('debit')->default(0);
            $table->bigInteger('credit')->default(0);
            $table->timestamp('posted_at');
            $table->index(['business_id', 'document_id']);
        });

        Schema::create('stock_movements', function (Blueprint $table) {
            $table->id();
            $table->foreignUuid('business_id')->constrained('businesses');
            $table->foreignUuid('item_id')->constrained('items');
            $table->bigInteger('qty_milli'); // negative = out
            $table->bigInteger('unit_cost');
            $table->foreignUuid('document_line_id')->nullable()->constrained('document_lines');
            $table->timestamp('moved_at');
            $table->index(['business_id', 'item_id']);
        });

        Schema::create('item_stock', function (Blueprint $table) {
            $table->foreignUuid('business_id')->constrained('businesses');
            $table->foreignUuid('item_id')->constrained('items');
            $table->bigInteger('qty_milli')->default(0); // cached; may go negative, never blocks a sale
            $table->unsignedBigInteger('version')->default(0); // so devices can pull stock balances
            $table->primary(['business_id', 'item_id']);
            $table->index(['business_id', 'version']);
        });

        Schema::create('outbox_events', function (Blueprint $table) {
            $table->id();
            $table->foreignUuid('business_id')->constrained('businesses');
            $table->string('type');
            $table->json('payload');
            $table->timestamp('published_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        foreach (['outbox_events', 'item_stock', 'stock_movements', 'ledger_entries', 'document_lines', 'documents', 'accounts', 'parties', 'items'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
