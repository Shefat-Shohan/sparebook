<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Auth\Contracts\SmsGateway;
use App\Modules\Auth\Support\PhoneNumber;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Tests\TestCase;

class OtpAuthTest extends TestCase
{
    use RefreshDatabase;

    private ?string $lastCode = null;

    protected function setUp(): void
    {
        parent::setUp();

        $this->app->instance(SmsGateway::class, new class($this) implements SmsGateway {
            public function __construct(private OtpAuthTest $test) {}

            public function send(string $phoneE164, string $message): void
            {
                preg_match('/\d{6}/', $message, $m);
                $this->test->capture($m[0]);
            }
        });
    }

    public function capture(string $code): void
    {
        $this->lastCode = $code;
    }

    public function test_it_normalizes_bangladeshi_phone_numbers(): void
    {
        foreach (['01712345678', '+8801712345678', '8801712345678', '০১৭১২৩৪৫৬৭৮', '017-1234 5678'] as $input) {
            $this->assertSame('+8801712345678', PhoneNumber::normalize($input), $input);
        }
        foreach (['01212345678', '0171234567', 'abc', ''] as $bad) {
            $this->assertNull(PhoneNumber::normalize($bad), $bad);
        }
    }

    public function test_phone_normalization_matches_shared_fixtures(): void
    {
        $cases = json_decode(file_get_contents(base_path('../../packages/fixtures/phone.json')), true);
        $this->assertNotEmpty($cases);
        foreach ($cases as $c) {
            $this->assertSame($c['expected'], PhoneNumber::normalize($c['input']), json_encode($c, JSON_UNESCAPED_UNICODE));
        }
    }

    public function test_login_creates_user_and_returns_device_token(): void
    {
        $this->postJson('/api/v1/auth/otp', ['phone' => '01712345678'])->assertStatus(202);

        $token = $this->postJson('/api/v1/auth/otp/verify', [
            'phone' => '+8801712345678', 'code' => $this->lastCode, 'device_name' => 'Counter phone',
        ])->assertOk()->json('token');

        $this->assertDatabaseHas('users', ['phone_e164' => '+8801712345678']);

        $this->withToken($token)->postJson('/api/v1/auth/logout')->assertNoContent();
        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_wrong_code_is_rejected_and_code_is_single_use(): void
    {
        $this->withoutMiddleware(ThrottleRequests::class);

        $this->postJson('/api/v1/auth/otp', ['phone' => '01712345678']);
        $code = $this->lastCode;
        $wrong = $code === '000000' ? '111111' : '000000';

        $this->postJson('/api/v1/auth/otp/verify', ['phone' => '01712345678', 'code' => $wrong, 'device_name' => 'x'])
            ->assertStatus(422);
        $this->postJson('/api/v1/auth/otp/verify', ['phone' => '01712345678', 'code' => $code, 'device_name' => 'x'])
            ->assertOk();
        $this->postJson('/api/v1/auth/otp/verify', ['phone' => '01712345678', 'code' => $code, 'device_name' => 'x'])
            ->assertStatus(422);
    }

    public function test_code_locks_after_too_many_wrong_attempts(): void
    {
        $this->withoutMiddleware(ThrottleRequests::class);

        $this->postJson('/api/v1/auth/otp', ['phone' => '01712345678']);
        $code = $this->lastCode;
        $wrong = $code === '000000' ? '111111' : '000000';

        foreach (range(1, 5) as $_) {
            $this->postJson('/api/v1/auth/otp/verify', ['phone' => '01712345678', 'code' => $wrong, 'device_name' => 'x']);
        }

        $this->postJson('/api/v1/auth/otp/verify', ['phone' => '01712345678', 'code' => $code, 'device_name' => 'x'])
            ->assertStatus(422);
    }

    public function test_invalid_phone_is_rejected_and_requests_are_rate_limited(): void
    {
        $this->postJson('/api/v1/auth/otp', ['phone' => '123'])->assertStatus(422);

        foreach (range(1, 3) as $_) {
            $this->postJson('/api/v1/auth/otp', ['phone' => '01712345678'])->assertStatus(202);
        }
        $this->postJson('/api/v1/auth/otp', ['phone' => '01712345678'])->assertStatus(429);
        // typing the same number another way does not get a fresh budget
        $this->postJson('/api/v1/auth/otp', ['phone' => '+8801712345678'])->assertStatus(429);
        $this->assertSame(0, User::count());
    }

    public function test_entering_a_code_has_its_own_limit_so_a_resent_code_still_works(): void
    {
        // Use up the whole sending budget for this number, then sign in with the last code.
        foreach (range(1, 3) as $_) {
            $this->postJson('/api/v1/auth/otp', ['phone' => '01712345678'])->assertStatus(202);
        }
        $this->postJson('/api/v1/auth/otp/verify', ['phone' => '01712345678', 'code' => $this->lastCode, 'device_name' => 'Phone'])
            ->assertOk();

        // Code entry is still limited on its own.
        foreach (range(1, 9) as $_) {
            $this->postJson('/api/v1/auth/otp/verify', ['phone' => '01712345678', 'code' => '000000', 'device_name' => 'Phone']);
        }
        $this->postJson('/api/v1/auth/otp/verify', ['phone' => '01712345678', 'code' => '000000', 'device_name' => 'Phone'])
            ->assertStatus(429);
    }
}
