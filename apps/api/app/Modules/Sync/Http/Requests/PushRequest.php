<?php

namespace App\Modules\Sync\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class PushRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'changes' => ['required', 'array', 'min:1', 'max:500'],
            'changes.*.table' => ['required', 'in:items,parties,sale,payment_in,purchase,payment_out,stock_adjust,reverse,expense,transfer,money_adjust'],
            'changes.*.data' => ['required', 'array'],
            'changes.*.data.id' => ['required', 'uuid'],
        ];
    }
}
