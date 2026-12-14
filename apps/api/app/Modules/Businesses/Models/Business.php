<?php

namespace App\Modules\Businesses\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class Business extends Model
{
    use HasUuids; // UUIDv7 in Laravel 13: time-ordered, safe to create on the device too.

    protected $fillable = ['name', 'kind', 'phone', 'district', 'settings', 'plan'];

    protected function casts(): array
    {
        return ['settings' => 'array'];
    }
}
