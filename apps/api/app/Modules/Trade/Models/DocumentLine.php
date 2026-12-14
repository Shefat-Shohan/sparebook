<?php

namespace App\Modules\Trade\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class DocumentLine extends Model
{
    use HasUuids;

    protected $table = 'document_lines';
    protected $guarded = [];
}
