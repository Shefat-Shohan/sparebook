<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('documents', function (Blueprint $table) {
            // Which money account the memo's money moved through: cash, bank, bkash or nagad. Null means cash.
            $table->string('account', 20)->nullable();
            // A transfer's destination account.
            $table->string('to_account', 20)->nullable();
            // An expense's category, such as rent or salary.
            $table->string('category', 40)->nullable();
            $table->string('note', 200)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('documents', function (Blueprint $table) {
            $table->dropColumn(['account', 'to_account', 'category', 'note']);
        });
    }
};
