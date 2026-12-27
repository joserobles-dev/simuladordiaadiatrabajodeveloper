<?php
declare(strict_types=1);

/**
 * Sala unica de videollamada WebRTC P2P.
 * La senalizacion (offer/answer/ice) se transporta por polling HTTP a traves
 * de la API, compatible con hosting compartido sin WebSocket.
 */

function webrtc_settings(): array
{
    $config = app_config()['webrtc'] ?? [];
    return [
        'room' => is_string($config['room'] ?? null) && $config['room'] !== '' ? $config['room'] : 'equipo',
        'peer_ttl_seconds' => max(5, (int) ($config['peer_ttl_seconds'] ?? 25)),
        'signal_ttl_seconds' => max(30, (int) ($config['signal_ttl_seconds'] ?? 120)),
        'max_signals_per_poll' => max(10, (int) ($config['max_signals_per_poll'] ?? 100)),
        'poll_interval_ms' => max(500, (int) ($config['poll_interval_ms'] ?? 1500)),
        'ice_servers' => is_array($config['ice_servers'] ?? null) ? $config['ice_servers'] : [],
    ];
}

function webrtc_require_peer(PDO $pdo, string $peerId, int $userId): array
{
    if (preg_match('/^[0-9a-f]{32}$/', $peerId) !== 1) {
        throw new InvalidArgumentException(t('api.webrtc_invalid_peer'));
    }
    $settings = webrtc_settings();
    $stmt = $pdo->prepare('SELECT * FROM webrtc_peers WHERE peer_id = :peer LIMIT 1');
    $stmt->execute([':peer' => $peerId]);
    $peer = $stmt->fetch();
    if ($peer === false || (string) $peer['room'] !== $settings['room']) {
        throw new AppException(t('api.webrtc_not_joined'), 409);
    }
    if ((int) $peer['user_id'] !== $userId) {
        throw new AppException(t('api.webrtc_peer_forbidden'), 403);
    }
    return $peer;
}

function webrtc_cleanup(PDO $pdo): void
{
    $settings = webrtc_settings();
    $pdo->prepare('DELETE FROM webrtc_peers WHERE TIMESTAMPDIFF(SECOND, last_seen, NOW()) > :ttl')
        ->execute([':ttl' => $settings['peer_ttl_seconds']]);
    $pdo->prepare('DELETE FROM webrtc_signals WHERE TIMESTAMPDIFF(SECOND, created_at, NOW()) > :ttl')
        ->execute([':ttl' => $settings['signal_ttl_seconds']]);
    $pdo->exec('DELETE s FROM webrtc_signals s LEFT JOIN webrtc_peers p ON p.peer_id = s.to_peer WHERE p.id IS NULL');
}

/** @return list<array{peer_id: string, user_id: int, display_name: string, joined_at: string}> */
function webrtc_active_peers(PDO $pdo, ?string $excludePeer = null): array
{
    $settings = webrtc_settings();
    $sql = 'SELECT peer_id, user_id, display_name, joined_at FROM webrtc_peers
            WHERE room = :room AND TIMESTAMPDIFF(SECOND, last_seen, NOW()) <= :ttl';
    $params = [':room' => $settings['room'], ':ttl' => $settings['peer_ttl_seconds']];
    if ($excludePeer !== null) {
        $sql .= ' AND peer_id <> :exclude';
        $params[':exclude'] = $excludePeer;
    }
    $sql .= ' ORDER BY joined_at ASC, id ASC';
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    return array_map(static fn(array $r): array => [
        'peer_id' => (string) $r['peer_id'],
        'user_id' => (int) $r['user_id'],
        'display_name' => (string) $r['display_name'],
        'joined_at' => (string) $r['joined_at'],
    ], $stmt->fetchAll());
}

function webrtc_join(PDO $pdo, array $user): array
{
    $settings = webrtc_settings();
    webrtc_cleanup($pdo);
    $peerId = bin2hex(random_bytes(16));
    $stmt = $pdo->prepare(
        'INSERT INTO webrtc_peers (room, user_id, peer_id, display_name)
         VALUES (:room, :uid, :peer, :name)'
    );
    $stmt->execute([
        ':room' => $settings['room'],
        ':uid' => (int) $user['id'],
        ':peer' => $peerId,
        ':name' => (string) $user['name'],
    ]);
    return [
        'peer_id' => $peerId,
        'room' => $settings['room'],
        'ice_servers' => $settings['ice_servers'],
        'poll_interval_ms' => $settings['poll_interval_ms'],
        'peers' => webrtc_active_peers($pdo, $peerId),
    ];
}

function webrtc_poll(PDO $pdo, array $user, string $peerId, int $afterId): array
{
    $settings = webrtc_settings();
    webrtc_require_peer($pdo, $peerId, (int) $user['id']);
    $pdo->prepare('UPDATE webrtc_peers SET last_seen = NOW() WHERE peer_id = :peer')
        ->execute([':peer' => $peerId]);
    webrtc_cleanup($pdo);

    $stmt = $pdo->prepare(
        'SELECT id, from_peer, to_peer, kind, payload, created_at
         FROM webrtc_signals
         WHERE to_peer = :peer AND id > :after
         ORDER BY id ASC LIMIT :limit'
    );
    $stmt->bindValue(':peer', $peerId);
    $stmt->bindValue(':after', max(0, $afterId), PDO::PARAM_INT);
    $stmt->bindValue(':limit', $settings['max_signals_per_poll'], PDO::PARAM_INT);
    $stmt->execute();
    $rows = $stmt->fetchAll();

    $signals = [];
    $lastId = max(0, $afterId);
    $delivered = [];
    foreach ($rows as $row) {
        $id = (int) $row['id'];
        $payload = json_decode((string) $row['payload'], true);
        $signals[] = [
            'id' => $id,
            'from_peer' => (string) $row['from_peer'],
            'kind' => (string) $row['kind'],
            'payload' => is_array($payload) ? $payload : null,
            'created_at' => (string) $row['created_at'],
        ];
        $delivered[] = $id;
        if ($id > $lastId) {
            $lastId = $id;
        }
    }
    if ($delivered !== []) {
        $placeholders = implode(',', array_fill(0, count($delivered), '?'));
        $delete = $pdo->prepare('DELETE FROM webrtc_signals WHERE id IN (' . $placeholders . ')');
        $delete->execute($delivered);
    }

    return [
        'peers' => webrtc_active_peers($pdo, $peerId),
        'signals' => $signals,
        'next_after' => $lastId,
    ];
}

function webrtc_signal(PDO $pdo, array $user, array $data): array
{
    $peerId = is_string($data['peer_id'] ?? null) ? $data['peer_id'] : '';
    $toPeer = is_string($data['to_peer'] ?? null) ? $data['to_peer'] : '';
    $kind = is_string($data['kind'] ?? null) ? $data['kind'] : '';
    $payload = $data['payload'] ?? null;

    webrtc_require_peer($pdo, $peerId, (int) $user['id']);
    if (!in_array($kind, ['offer', 'answer', 'ice'], true)) {
        throw new InvalidArgumentException(t('api.webrtc_invalid_signal'));
    }
    if (preg_match('/^[0-9a-f]{32}$/', $toPeer) !== 1 || $toPeer === $peerId) {
        throw new InvalidArgumentException(t('api.webrtc_invalid_signal'));
    }
    if (!is_array($payload)) {
        throw new InvalidArgumentException(t('api.webrtc_invalid_signal'));
    }
    $target = $pdo->prepare('SELECT 1 FROM webrtc_peers WHERE peer_id = :peer AND room = :room LIMIT 1');
    $settings = webrtc_settings();
    $target->execute([':peer' => $toPeer, ':room' => $settings['room']]);
    if ($target->fetchColumn() === false) {
        throw new AppException(t('api.webrtc_peer_gone'), 404);
    }
    $encoded = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (!is_string($encoded) || strlen($encoded) > 32768) {
        throw new InvalidArgumentException(t('api.webrtc_invalid_signal'));
    }
    $stmt = $pdo->prepare(
        'INSERT INTO webrtc_signals (room, from_peer, to_peer, kind, payload)
         VALUES (:room, :from, :to, :kind, :payload)'
    );
    $stmt->execute([
        ':room' => $settings['room'],
        ':from' => $peerId,
        ':to' => $toPeer,
        ':kind' => $kind,
        ':payload' => $encoded,
    ]);
    return ['id' => (int) $pdo->lastInsertId()];
}

function webrtc_leave(PDO $pdo, array $user, string $peerId): void
{
    webrtc_require_peer($pdo, $peerId, (int) $user['id']);
    $pdo->prepare('DELETE FROM webrtc_peers WHERE peer_id = :peer')->execute([':peer' => $peerId]);
    $pdo->prepare('DELETE FROM webrtc_signals WHERE from_peer = :from_peer OR to_peer = :to_peer')
        ->execute([':from_peer' => $peerId, ':to_peer' => $peerId]);
}
