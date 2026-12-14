<?php

namespace App\Modules\Auth\Support;

final class PhoneNumber
{
    /** Accepts 01XXXXXXXXX, +8801XXXXXXXXX, 8801XXXXXXXXX and Bangla digits; returns +8801XXXXXXXXX or null. */
    public static function normalize(string $input): ?string
    {
        $digits = strtr(trim($input), array_combine(
            mb_str_split('০১২৩৪৫৬৭৮৯'),
            mb_str_split('0123456789'),
        ));
        $digits = preg_replace('/[\s\-()]/', '', $digits);
        $digits = ltrim((string) $digits, '+');

        if (str_starts_with($digits, '880')) {
            $digits = '0'.substr($digits, 3);
        }

        return preg_match('/^01[3-9]\d{8}$/', $digits) ? '+88'.$digits : null;
    }
}
