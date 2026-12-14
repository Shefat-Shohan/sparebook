<?php

namespace App\Modules\Shared\Console;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\Process;

/**
 * Takes a consistent copy of the whole database and checks it before keeping it. A backup that was never
 * opened is not a backup, so a SQLite copy is integrity-checked and compared with the live row counts, a PostgreSQL dump
 * is read back with pg_restore, and a failed one is deleted rather than left to be trusted later.
 */
class BackupDatabase extends Command
{
    protected $signature = 'backup:run {--keep=14 : How many of the newest backups to keep} {--to= : Folder for the copy (default BACKUP_PATH or storage/app/backups)}';

    protected $description = 'Back up the database, verify the copy, and delete the oldest backups beyond --keep';

    public function handle(): int
    {
        $dir = $this->option('to') ?: env('BACKUP_PATH', storage_path('app/backups'));
        if (! is_dir($dir) && ! mkdir($dir, 0700, true) && ! is_dir($dir)) {
            $this->error("Cannot create {$dir}");

            return self::FAILURE;
        }

        $driver = DB::connection()->getDriverName();
        $stamp = now()->format('Ymd-His-u'); // microseconds too, so two backups in one second never collide

        $file = match ($driver) {
            'sqlite' => $this->backupSqlite("{$dir}/sparebook-{$stamp}.sqlite"),
            'pgsql' => $this->backupPostgres("{$dir}/sparebook-{$stamp}.dump"),
            default => $this->problem("Backups are not set up for the {$driver} database"),
        };
        if ($file === null) {
            return self::FAILURE;
        }

        $this->prune($dir, max(1, (int) $this->option('keep')));
        $this->info('Backup saved: '.$file.' ('.number_format(filesize($file)).' bytes)');

        return self::SUCCESS;
    }

    private function problem(string $message): ?string
    {
        $this->error($message);

        return null;
    }

    private function backupSqlite(string $path): ?string
    {
        // VACUUM INTO writes a complete, consistent copy even while the app is serving requests.
        DB::connection()->statement('VACUUM INTO ?', [$path]);

        $copy = new \PDO('sqlite:'.$path);
        $check = $copy->query('PRAGMA integrity_check')->fetchColumn();
        $failure = $check !== 'ok' ? "integrity check said: {$check}" : null;

        foreach (['businesses', 'documents', 'parties', 'items', 'ledger_entries'] as $table) {
            $live = (int) DB::table($table)->count();
            $kept = (int) $copy->query("SELECT COUNT(*) FROM {$table}")->fetchColumn();
            if ($kept !== $live) {
                $failure ??= "{$table} has {$kept} rows in the copy but {$live} live";
            }
        }
        $copy = null; // release the file before deleting on Windows

        if ($failure !== null) {
            @unlink($path);

            return $this->problem("Backup rejected, {$failure}");
        }

        return $path;
    }

    private function backupPostgres(string $path): ?string
    {
        $c = config('database.connections.'.config('database.default'));
        $process = new Process(
            [$this->pgTool('pg_dump'), '--format=custom', '--no-owner', '--host', $c['host'], '--port', (string) $c['port'], '--username', $c['username'], '--file', $path, $c['database']],
            null,
            ['PGPASSWORD' => (string) $c['password']], // in the environment, never on the command line
            null,
            600,
        );

        try {
            $process->run();
        } catch (\Throwable $e) {
            return $this->problem('pg_dump could not run: '.$e->getMessage());
        }

        if (! $process->isSuccessful() || ! is_file($path) || filesize($path) === 0) {
            @unlink($path);

            return $this->problem('pg_dump failed: '.trim($process->getErrorOutput()));
        }

        // A dump that pg_restore cannot read back is not a backup.
        $check = new Process([$this->pgTool('pg_restore'), '--list', $path], null, null, null, 120);
        $check->run();
        if (! $check->isSuccessful() || ! str_contains($check->getOutput(), 'TABLE DATA public businesses')) {
            @unlink($path);

            return $this->problem('Backup rejected, pg_restore could not read it: '.trim($check->getErrorOutput()));
        }

        return $path;
    }

    /** PG_BIN_PATH points at the PostgreSQL client tools when they are not on PATH (as on Windows). */
    private function pgTool(string $name): string
    {
        $bin = (string) env('PG_BIN_PATH', '');

        return $bin === '' ? $name : rtrim($bin, '/\\').DIRECTORY_SEPARATOR.$name;
    }

    private function prune(string $dir, int $keep): void
    {
        $files = glob($dir.'/sparebook-*.{sqlite,dump}', GLOB_BRACE) ?: [];
        rsort($files); // the timestamp in the name sorts newest first
        foreach (array_slice($files, $keep) as $old) {
            @unlink($old);
        }
    }
}
