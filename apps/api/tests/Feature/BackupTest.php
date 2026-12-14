<?php

namespace Tests\Feature;

use App\Modules\Businesses\Models\Business;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\Artisan;
use Symfony\Component\Process\Process;
use Tests\TestCase;

/** Needs real (non-transactional) database access: pg_dump runs in its own session and cannot see uncommitted rows. */
class BackupTest extends TestCase
{
    use DatabaseMigrations;

    private string $dir;

    protected function setUp(): void
    {
        parent::setUp();
        $this->dir = sys_get_temp_dir().'/sparebook-backup-test-'.bin2hex(random_bytes(4));
    }

    protected function tearDown(): void
    {
        foreach (glob($this->dir.'/*') ?: [] as $f) {
            @unlink($f);
        }
        @rmdir($this->dir);
        parent::tearDown();
    }

    public function test_a_backup_is_a_complete_openable_copy(): void
    {
        $shop = Business::create(['name' => 'দোকান']);

        $this->assertSame(0, Artisan::call('backup:run', ['--to' => $this->dir]));

        $files = glob($this->dir.'/sparebook-*.dump');
        $this->assertCount(1, $files);
        // Read the businesses rows back out of the dump, as a restore would.
        $data = $this->restoredBusinesses($files[0]);
        $this->assertStringContainsString($shop->id, $data);
        $this->assertStringContainsString('দোকান', $data);
        // later changes do not leak into an earlier backup
        Business::create(['name' => 'Other']);
        $this->assertStringNotContainsString('Other', $this->restoredBusinesses($files[0]));
    }

    private function restoredBusinesses(string $dump): string
    {
        $bin = (string) env('PG_BIN_PATH', '');
        $restore = $bin === '' ? 'pg_restore' : rtrim($bin, '/\\').DIRECTORY_SEPARATOR.'pg_restore';
        $process = new Process([$restore, '--data-only', '--table=businesses', '--file=-', $dump]);
        $process->mustRun();

        return $process->getOutput();
    }

    public function test_only_the_newest_backups_are_kept(): void
    {
        mkdir($this->dir, 0700, true);
        foreach (['20200101', '20200102', '20200103'] as $day) {
            touch("{$this->dir}/sparebook-{$day}-000000-000000.dump");
        }
        touch($this->dir.'/notes.txt'); // not a backup: never deleted

        $this->assertSame(0, Artisan::call('backup:run', ['--to' => $this->dir, '--keep' => 2]));

        $names = array_map('basename', glob($this->dir.'/*'));
        sort($names);
        $this->assertCount(3, $names); // notes + the 2 newest backups
        $this->assertContains('notes.txt', $names);
        $this->assertNotContains('sparebook-20200101-000000-000000.dump', $names);
        $this->assertNotContains('sparebook-20200102-000000-000000.dump', $names);
        $this->assertContains('sparebook-20200103-000000-000000.dump', $names);
    }

    public function test_the_backup_is_scheduled_daily(): void
    {
        $this->artisan('schedule:list')->expectsOutputToContain('backup:run')->assertSuccessful();
    }
}
