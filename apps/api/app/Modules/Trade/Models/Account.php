<?php

namespace App\Modules\Trade\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class Account extends Model
{
    use HasUuids;

    public $timestamps = false;
    protected $guarded = [];
}
