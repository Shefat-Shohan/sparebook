<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Businesses\Models\Business;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class SecurityTest extends TestCase
{
    use RefreshDatabase;

    private function person(string $phone): User
    {
        return User::create(['phone_e164' => $phone, 'name' => $phone]);
    }

    /** A request as if it came from the phone holding this token (a real bearer token, not actingAs). */
    private function as(string $plainToken): self
    {
        $this->app['auth']->forgetGuards(); // a new request: nothing remembered from the last one

        return $this->withToken($plainToken);
    }

    public function test_a_person_sees_only_their_own_devices_and_which_one_is_this(): void
    {
        $me = $this->person('+8801700000001');
        $mine = $me->createToken('Shop phone')->plainTextToken;
        $me->createToken('Old phone');
        $this->person('+8801700000002')->createToken('Stranger phone');

        $devices = $this->as($mine)->getJson('/api/v1/devices')->assertOk()->json('devices');

        $this->assertEqualsCanonicalizing(['Shop phone', 'Old phone'], array_column($devices, 'name'));
        $current = array_values(array_filter($devices, fn ($d) => $d['current']));
        $this->assertCount(1, $current);
        $this->assertSame('Shop phone', $current[0]['name']);
    }

    public function test_a_lost_phone_can_be_signed_out_from_another_and_stops_working_at_once(): void
    {
        $me = $this->person('+8801700000001');
        $good = $me->createToken('Shop phone')->plainTextToken;
        $lost = $me->createToken('Lost phone');

        $this->as($lost->plainTextToken)->getJson('/api/v1/me')->assertOk();

        $this->as($good)->deleteJson('/api/v1/devices/'.$lost->accessToken->id)->assertNoContent();

        $this->as($lost->plainTextToken)->getJson('/api/v1/me')->assertUnauthorized();
        $this->as($good)->getJson('/api/v1/me')->assertOk();
    }

    public function test_one_person_cannot_sign_out_anothers_device_and_cannot_remove_the_current_one_here(): void
    {
        $me = $this->person('+8801700000001');
        $mine = $me->createToken('Shop phone');
        $theirs = $this->person('+8801700000002')->createToken('Stranger phone');

        $this->as($mine->plainTextToken)->deleteJson('/api/v1/devices/'.$theirs->accessToken->id)->assertNotFound();
        $this->as($theirs->plainTextToken)->getJson('/api/v1/me')->assertOk(); // untouched

        $this->as($mine->plainTextToken)->deleteJson('/api/v1/devices/'.$mine->accessToken->id)->assertStatus(422);
    }

    public function test_devices_need_a_signed_in_phone(): void
    {
        $this->getJson('/api/v1/devices')->assertUnauthorized();
        $this->deleteJson('/api/v1/devices/1')->assertUnauthorized();
    }

    public function test_a_token_stops_working_after_it_expires(): void
    {
        config(['sanctum.expiration' => 60]);
        $token = $this->person('+8801700000001')->createToken('Shop phone')->plainTextToken;

        $this->as($token)->getJson('/api/v1/me')->assertOk();

        $this->travel(61)->minutes();
        $this->as($token)->getJson('/api/v1/me')->assertUnauthorized();
    }

    public function test_tokens_last_ninety_days_unless_configured_otherwise(): void
    {
        $this->assertSame(60 * 24 * 90, config('sanctum.expiration'));
    }

    public function test_the_web_counter_may_call_the_api_but_other_sites_may_not(): void
    {
        $asked = ['Access-Control-Request-Method' => 'POST', 'Access-Control-Request-Headers' => 'authorization,content-type,x-business-id'];

        $ok = $this->call('OPTIONS', '/api/v1/sync/push', [], [], [], $this->transformHeadersToServerVars($asked + ['Origin' => 'http://localhost:5173']));
        $this->assertSame('http://localhost:5173', $ok->headers->get('Access-Control-Allow-Origin'));
        $this->assertStringContainsString('x-business-id', strtolower((string) $ok->headers->get('Access-Control-Allow-Headers')));

        $other = $this->call('OPTIONS', '/api/v1/sync/push', [], [], [], $this->transformHeadersToServerVars($asked + ['Origin' => 'https://evil.example']));
        $this->assertNull($other->headers->get('Access-Control-Allow-Origin'));

        // a real request from the allowed site carries the header too, so the browser lets the page read it
        $real = $this->withHeaders(['Origin' => 'http://localhost:5173'])->getJson('/api/v1/health');
        $this->assertSame('http://localhost:5173', $real->headers->get('Access-Control-Allow-Origin'));
    }

    public function test_too_many_requests_are_slowed_down(): void
    {
        $token = $this->person('+8801700000001')->createToken('Shop phone')->plainTextToken;

        for ($i = 0; $i < 60; $i++) {
            $this->as($token)->getJson('/api/v1/me')->assertOk();
        }
        $this->as($token)->getJson('/api/v1/me')->assertStatus(429);
    }
}
