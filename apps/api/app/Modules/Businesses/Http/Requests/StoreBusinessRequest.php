<?php

namespace App\Modules\Businesses\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreBusinessRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'kind' => ['nullable', Rule::in(['retail', 'wholesale', 'repair'])],
            'district' => ['nullable', 'string', 'max:100'],
        ];
    }
}
