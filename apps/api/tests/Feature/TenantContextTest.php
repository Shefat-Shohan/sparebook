<?php

namespace Tests\Feature;

use App\Modules\Businesses\Models\Business;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TenantContextTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_reports_health(): void
    {
        $this->getJson('/api/v1/health')->assertOk()->assertJson(['status' => 'ok']);
    }

    public function test_sync_requires_sign_in(): void
    {
        $this->postJson('/api/v1/sync/push', ['changes' => []])->assertUnauthorized();
        $this->getJson('/api/v1/sync/pull')->assertUnauthorized();
        $this->getJson('/api/v1/me')->assertUnauthorized();
        $this->postJson('/api/v1/businesses', ['name' => 'X'])->assertUnauthorized();
    }

    public function test_it_rejects_requests_without_a_valid_business(): void
    {
        $this->getJson('/api/v1/whoami')->assertStatus(400);
        $this->getJson('/api/v1/whoami', ['X-Business-Id' => '00000000-0000-7000-8000-000000000000'])->assertStatus(400);
    }

    public function test_it_sets_the_business_context_from_the_header(): void
    {
        $business = Business::create(['name' => 'Test Shop']);

        $this->assertSame('7', $business->id[14], 'ids are UUIDv7');

        $this->getJson('/api/v1/whoami', ['X-Business-Id' => $business->id])
            ->assertOk()->assertJson(['business_id' => $business->id]);
    }
}

