<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\Auth\Models\Membership;
use App\Modules\Businesses\Models\Business;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BusinessTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        $this->user = User::create(['name' => 'Owner', 'phone_e164' => '+8801712345678']);
        Sanctum::actingAs($this->user);
    }

    public function test_me_lists_only_my_shops(): void
    {
        $mine = Business::create(['name' => 'Rahim Parts']);
        Membership::create(['business_id' => $mine->id, 'user_id' => $this->user->id, 'role' => 'owner']);
        Business::create(['name' => 'Someone Else']);

        $this->getJson('/api/v1/me')->assertOk()
            ->assertJsonPath('user.phone_e164', '+8801712345678')
            ->assertJsonCount(1, 'businesses')
            ->assertJsonPath('businesses.0.name', 'Rahim Parts')
            ->assertJsonPath('businesses.0.role', 'owner');
    }

    public function test_creating_a_shop_makes_me_its_owner(): void
    {
        $id = $this->postJson('/api/v1/businesses', ['name' => 'New Shop', 'kind' => 'wholesale'])
            ->assertCreated()->assertJsonPath('role', 'owner')->json('id');

        $this->assertDatabaseHas('memberships', ['business_id' => $id, 'user_id' => $this->user->id, 'role' => 'owner']);
        $this->getJson('/api/v1/me')->assertJsonCount(1, 'businesses');
    }

    public function test_a_shop_needs_a_name_and_a_known_kind(): void
    {
        $this->postJson('/api/v1/businesses', [])->assertStatus(422)->assertJsonValidationErrors('name');
        $this->postJson('/api/v1/businesses', ['name' => 'X', 'kind' => 'bank'])->assertStatus(422)->assertJsonValidationErrors('kind');
    }
}
