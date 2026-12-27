<?php
declare(strict_types=1);

/**
 * Limitacion de intentos compartida entre peticiones.
 *
 * Se guarda en la tabla rate_limits para que el contador sea comun a todos
 * los procesos PHP del hosting. Si la base de datos o la tabla no estan
 * disponibles, se usa un archivo temporal como respaldo.
 */

function shared_rate_limit_key(string $scope, string $identifier): string
{
    return hash('sha256', $scope . '|' . $identifier);
}

function shared_rate_limit_fallback_path(string $key): string
{
    return rtrim(sys_get_temp_dir(), '/\\') . DIRECTORY_SEPARATOR . 'simulador_rl_' . $key . '.json';
}

/** @return int[] */
function shared_rate_limit_fallback_recent(string $key, int $window): array
{
    $path = shared_rate_limit_fallback_path($key);
    $raw = @file_get_contents($path);
    if (!is_string($raw) || $raw === '') {
        return [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        return [];
    }
    $now = time();
    $recent = [];
    foreach ($data as $ts) {
        if (is_int($ts) && ($now - $ts) < $window) {
            $recent[] = $ts;
        }
    }
    return $recent;
}

function shared_rate_limit_blocked(string $key, int $max, int $window): bool
{
    $blocked = false;
    try {
        $pdo = db();
        $stmt = $pdo->prepare('SELECT attempts, window_started_at FROM rate_limits WHERE bucket_key = :key LIMIT 1');
        $stmt->execute([':key' => $key]);
        $row = $stmt->fetch();
        if ($row !== false) {
            $started = (int) $row['window_started_at'];
            if ((time() - $started) < $window && (int) $row['attempts'] >= $max) {
                $blocked = true;
            }
        }
    } catch (Throwable $e) {
        // Si la BD no esta disponible se consulta el respaldo temporal.
    }
    if ($blocked) {
        return true;
    }
    return count(shared_rate_limit_fallback_recent($key, $window)) >= $max;
}

function shared_rate_limit_record(string $key, int $window): void
{
    $now = time();
    $cutoff = $now - $window;
    try {
        $pdo = db();
        $stmt = $pdo->prepare(
            'INSERT INTO rate_limits (bucket_key, attempts, window_started_at)
             VALUES (:key, 1, :now)
             ON DUPLICATE KEY UPDATE
                attempts = IF(window_started_at <= :cutoff, 1, attempts + 1),
                window_started_at = IF(window_started_at <= :cutoff2, :now2, window_started_at)'
        );
        $stmt->execute([
            ':key' => $key,
            ':now' => $now,
            ':now2' => $now,
            ':cutoff' => $cutoff,
            ':cutoff2' => $cutoff,
        ]);
        if (random_int(1, 50) === 1) {
            try {
                $cleanup = $pdo->prepare('DELETE FROM rate_limits WHERE window_started_at < :old');
                $cleanup->execute([':old' => $now - 86400]);
            } catch (Throwable $ignored) {
            }
        }
        return;
    } catch (Throwable $e) {
        log_app('Rate limit compartido no disponible, usando archivo temporal: ' . $e->getMessage());
    }

    $recent = shared_rate_limit_fallback_recent($key, $window);
    $recent[] = $now;
    @file_put_contents(shared_rate_limit_fallback_path($key), json_encode($recent), LOCK_EX);
}

function shared_rate_limit_clear(string $key): void
{
    try {
        $pdo = db();
        $stmt = $pdo->prepare('DELETE FROM rate_limits WHERE bucket_key = :key');
        $stmt->execute([':key' => $key]);
    } catch (Throwable $e) {
        // Si la BD falla, limpiamos tambien el archivo de respaldo.
    }
    $path = shared_rate_limit_fallback_path($key);
    if (is_file($path)) {
        @unlink($path);
    }
}

function request_client_ip(): string
{
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    return is_string($ip) && $ip !== '' ? $ip : 'unknown';
}
