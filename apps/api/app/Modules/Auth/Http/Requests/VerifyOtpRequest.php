<?php

namespace App\Modules\Auth\Http\Requests;

class VerifyOtpRequest extends RequestOtpRequest
{
    public function rules(): array
    {
        return [
            ...parent::rules(),
            'code' => ['required', 'digits:6'],
            'device_name' => ['required', 'string', 'max:100'],
        ];
    }
}
