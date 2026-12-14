<?php

namespace App\Modules\Trade\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Document extends Model
{
    use HasUuids;

    protected $table = 'documents';
    protected $guarded = [];

    public function lines(): HasMany
    {
        return $this->hasMany(DocumentLine::class);
    }
}
