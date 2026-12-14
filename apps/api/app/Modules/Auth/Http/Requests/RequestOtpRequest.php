<?php

namespace App\Modules\Auth\Http\Requests;

use App\Modules\Auth\Support\PhoneNumber;
use Illuminate\Foundation\Http\FormRequest;

class RequestOtpRequest extends FormRequest
{
    public function rules(): array
    {
        return ['phone' => ['required', 'string', 'max:20']];
    }

    public function after(): array
    {
        return [function ($validator) {
            if (! $validator->errors()->has('phone') && PhoneNumber::normalize($this->string('phone')) === null) {
                $validator->errors()->add('phone', 'invalid_phone');
            }
        }];
    }

    public function phone(): string
    {
        return PhoneNumber::normalize($this->string('phone'));
    }
}
