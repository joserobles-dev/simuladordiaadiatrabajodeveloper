<?php
// app/src/helpers.php

/**
 * Función para actualizar el modo de aprendizaje de un usuario.
 * Implementa la lógica de permisos definida en el punto 9 de la especificación.
 *
 * @param PDO $pdo Instancia de conexión a la DB.
 * @param array $actor Datos del actor (ej: ['id' => 1, 'sprint_role' => 'qa']).
 * @param int $targetUserId ID del usuario.
 * @param string $mode El modo deseado ('guided' o 'free').
 * @param bool|null $lock Si es true, el profesor no puede cambiar el modo.
 * @throws InvalidArgumentException Si el modo no es válido.
 * @throws RuntimeException Si hay problemas con el usuario o los permisos.
 */
function updateLearningMode(PDO $pdo, array $actor, int $targetUserId, string $mode, ?bool $lock = null): void
{
    if (!in_array($mode, ['guided', 'free'], true)) {
        throw new InvalidArgumentException('Modo no válido. Debe ser "guided" o "free".');
    }

    // 1. Buscar el usuario objetivo
    $stmt = $pdo->prepare('SELECT id, mode_locked_by_teacher FROM users WHERE id = :id');
    $stmt->execute([':id' => $targetUserId]);
    $target = $stmt->fetch(PDO::FETCH_ASSOC);

    if ($target === false) {
        throw new RuntimeException('Alumno no encontrado.');
    }

    // 2. Verificar permisos
    $isTeacher = ($actor['sprint_role'] ?? '') === 'teacher';
    $isSelf = (int) $actor['id'] === $targetUserId;
    $isLocked = (int) $target['mode_locked_by_teacher'] === 1;

    if (!$isTeacher && (!$isSelf || $isLocked)) {
        throw new RuntimeException('No tienes permiso para cambiar este modo.');
    }

    // 3. Ejecutar la actualización
    if ($isTeacher && $lock !== null) {
        $upd = $pdo->prepare(
            'UPDATE users SET learning_mode = :mode, mode_locked_by_teacher = :locked WHERE id = :id'
        );
    } else {
        $upd = $pdo->prepare('UPDATE users SET learning_mode = :mode WHERE id = :id');

        $upd->execute([
        $upd->execute([
            ':mode' => $mode,
            ':locked' => $lock ? 1 : 0,
            ':id' => $targetUserId,
        ]);
    } else {
        $upd = $pdo::prepare('UPDATE users SET learning_mode = :mode WHERE id = :id');
        $upd->execute([
            ':mode' => $mode,
            ':id' => $targetUserId,
        ]);
    }
}
