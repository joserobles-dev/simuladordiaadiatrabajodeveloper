<?php
declare(strict_types=1);

/**
 * Copia de seguridad y reinicio de la base de datos desde el panel docente.
 *
 * El volcado se genera con PHP/PDO (sin depender de mysqldump) para que
 * funcione igual en Docker y en hosting compartido, y se guarda en una
 * carpeta interna bloqueada por .htaccess. Si la copia falla, no se toca
 * la base de datos.
 */

/** Identificador SQL entre comillas invertidas. */
function quote_sql_identifier(string $identifier): string
{
    return '`' . str_replace('`', '``', $identifier) . '`';
}

/**
 * Divide un script SQL en sentencias, respetando cadenas, identificadores
 * entre comillas invertidas y comentarios de línea o de bloque.
 *
 * @return list<string>
 */
function split_sql_script(string $sql): array
{
    $statements = [];
    $buffer = '';
    $length = strlen($sql);
    $quote = null;

    for ($i = 0; $i < $length; $i++) {
        $char = $sql[$i];

        if ($quote !== null) {
            $buffer .= $char;
            if ($char === '\\' && $quote !== '`' && $i + 1 < $length) {
                $buffer .= $sql[++$i];
                continue;
            }
            if ($char === $quote) {
                if ($i + 1 < $length && $sql[$i + 1] === $quote) {
                    $buffer .= $sql[++$i];
                } else {
                    $quote = null;
                }
            }
            continue;
        }

        if ($char === "'" || $char === '"' || $char === '`') {
            $quote = $char;
            $buffer .= $char;
            continue;
        }

        if (
            $char === '-'
            && $i + 1 < $length
            && $sql[$i + 1] === '-'
            && ($i + 2 >= $length || ctype_space($sql[$i + 2]))
        ) {
            $i += 2;
            while ($i < $length && $sql[$i] !== "\n") {
                $i++;
            }
            $buffer .= "\n";
            continue;
        }

        if ($char === '#') {
            while ($i < $length && $sql[$i] !== "\n") {
                $i++;
            }
            $buffer .= "\n";
            continue;
        }

        if ($char === '/' && $i + 1 < $length && $sql[$i + 1] === '*') {
            $i += 2;
            while ($i + 1 < $length && !($sql[$i] === '*' && $sql[$i + 1] === '/')) {
                $i++;
            }
            $i++;
            $buffer .= ' ';
            continue;
        }

        if ($char === ';') {
            $statement = trim($buffer);
            if ($statement !== '') {
                $statements[] = $statement;
            }
            $buffer = '';
            continue;
        }

        $buffer .= $char;
    }

    $statement = trim($buffer);
    if ($statement !== '') {
        $statements[] = $statement;
    }

    return $statements;
}

/** Escribe todo el contenido o lanza excepción. */
function write_backup_chunk($handle, string $data): void
{
    $length = strlen($data);
    $written = 0;
    while ($written < $length) {
        $result = fwrite($handle, substr($data, $written));
        if ($result === false || $result === 0) {
            throw new RuntimeException('No se pudo escribir la copia de seguridad.');
        }
        $written += $result;
    }
}

/**
 * Crea una copia SQL completa de todas las tablas de la base de datos.
 *
 * @return array{name: string, size: int, tables: int, rows: int}
 */
function create_database_backup(PDO $pdo, string $backupDir): array
{
    $backupDir = rtrim($backupDir, "/\\");
    if ($backupDir === '') {
        throw new AppException(t('api.reset_backup_failed'), 500);
    }

    if (!is_dir($backupDir) && !@mkdir($backupDir, 0700, true) && !is_dir($backupDir)) {
        log_app('No se pudo crear el directorio de copias de seguridad.');
        throw new AppException(t('api.reset_backup_failed'), 500);
    }
    if (!is_writable($backupDir)) {
        log_app('El directorio de copias de seguridad no tiene escritura.');
        throw new AppException(t('api.reset_backup_failed'), 500);
    }

    $filename = 'db-backup-' . date('Ymd-His') . '-' . bin2hex(random_bytes(4)) . '.sql';
    $finalPath = $backupDir . DIRECTORY_SEPARATOR . $filename;
    $tmpPath = $backupDir . DIRECTORY_SEPARATOR . '.tmp-' . bin2hex(random_bytes(6)) . '.sql';
    $handle = @fopen($tmpPath, 'wb');
    if ($handle === false) {
        log_app('No se pudo abrir el archivo temporal de la copia.');
        throw new AppException(t('api.reset_backup_failed'), 500);
    }

    $tableCount = 0;
    $rowCount = 0;
    $transactionStarted = false;

    try {
        $pdo->exec('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ');
        $pdo->exec('START TRANSACTION WITH CONSISTENT SNAPSHOT');
        $transactionStarted = true;

        write_backup_chunk(
            $handle,
            "-- Simulador de Equipo Fullstack - copia de seguridad\n"
            . "-- Fecha: " . date('c') . "\n"
            . "-- Motor: MySQL/MariaDB (PDO)\n\n"
            . "SET NAMES utf8mb4;\n"
            . "SET FOREIGN_KEY_CHECKS=0;\n\n"
        );

        $tables = [];
        foreach ($pdo->query('SHOW FULL TABLES')->fetchAll(PDO::FETCH_NUM) as $row) {
            $name = (string) ($row[0] ?? '');
            $type = strtoupper((string) ($row[1] ?? ''));
            if ($name !== '' && $type === 'BASE TABLE') {
                $tables[] = $name;
            }
        }

        foreach ($tables as $table) {
            $quotedTable = quote_sql_identifier($table);
            $createResult = $pdo->query('SHOW CREATE TABLE ' . $quotedTable);
            $createRow = $createResult !== false ? $createResult->fetch(PDO::FETCH_NUM) : false;
            if (!is_array($createRow) || !isset($createRow[1])) {
                throw new RuntimeException('No se pudo leer el esquema de la tabla ' . $table);
            }

            write_backup_chunk(
                $handle,
                'DROP TABLE IF EXISTS ' . $quotedTable . ";\n" . $createRow[1] . ";\n\n"
            );

            $rows = $pdo->query('SELECT * FROM ' . $quotedTable);
            if ($rows === false) {
                throw new RuntimeException('No se pudo leer la tabla ' . $table);
            }
            $columnCount = $rows->columnCount();
            $columnNames = [];
            for ($c = 0; $c < $columnCount; $c++) {
                $meta = $rows->getColumnMeta($c);
                $columnNames[] = (string) ($meta['name'] ?? ('col' . $c));
            }
            $columnList = implode(', ', array_map('quote_sql_identifier', $columnNames));

            while (($values = $rows->fetch(PDO::FETCH_NUM)) !== false) {
                $encoded = [];
                foreach ($values as $value) {
                    if ($value === null) {
                        $encoded[] = 'NULL';
                    } elseif (is_int($value) || is_float($value)) {
                        $encoded[] = (string) $value;
                    } else {
                        $quoted = $pdo->quote((string) $value);
                        if ($quoted === false) {
                            throw new RuntimeException('No se pudo escapar un valor de ' . $table);
                        }
                        $encoded[] = $quoted;
                    }
                }
                write_backup_chunk(
                    $handle,
                    'INSERT INTO ' . $quotedTable . ' (' . $columnList . ') VALUES ('
                    . implode(', ', $encoded) . ");\n"
                );
                $rowCount++;
            }
            write_backup_chunk($handle, "\n");
            $tableCount++;
        }

        write_backup_chunk($handle, "SET FOREIGN_KEY_CHECKS=1;\n");

        if (!fflush($handle)) {
            throw new RuntimeException('No se pudo vaciar el búfer de la copia.');
        }
        fclose($handle);
        $handle = null;

        $pdo->exec('COMMIT');
        $transactionStarted = false;

        if (!@rename($tmpPath, $finalPath)) {
            throw new RuntimeException('No se pudo mover la copia a su ubicación final.');
        }
        @chmod($finalPath, 0600);
        $size = @filesize($finalPath);

        return [
            'name' => $filename,
            'size' => $size === false ? 0 : (int) $size,
            'tables' => $tableCount,
            'rows' => $rowCount,
        ];
    } catch (Throwable $e) {
        if (is_resource($handle)) {
            @fclose($handle);
        }
        @unlink($tmpPath);
        if ($transactionStarted) {
            try {
                $pdo->exec('ROLLBACK');
            } catch (Throwable $ignored) {
            }
        }
        if ($e instanceof AppException) {
            throw $e;
        }
        log_app('Error creando copia de seguridad: ' . $e->getMessage());
        throw new AppException(t('api.reset_backup_failed'), 500);
    }
}

/**
 * Crea la copia de seguridad y después reconstruye la base de datos desde
 * el esquema y el seed configurados.
 *
 * @param array<string, mixed> $config
 * @return array{backup: array{name: string, size: int, tables: int, rows: int}, tables: int, seeded: bool}
 */
function reset_database_with_backup(PDO $pdo, array $config): array
{
    $backupDir = isset($config['backup_dir']) && is_string($config['backup_dir']) && $config['backup_dir'] !== ''
        ? $config['backup_dir']
        : dirname(__DIR__) . '/storage/backups';
    $schemaFile = isset($config['schema_file']) && is_string($config['schema_file']) ? $config['schema_file'] : '';
    $seedFile = $config['seed_file'] ?? null;

    if ($schemaFile === '' || !is_readable($schemaFile)) {
        throw new AppException(t('api.reset_scripts_missing'), 500);
    }
    $schemaSql = @file_get_contents($schemaFile);
    if (!is_string($schemaSql) || trim($schemaSql) === '') {
        throw new AppException(t('api.reset_scripts_missing'), 500);
    }

    $seedSql = null;
    if ($seedFile !== null && $seedFile !== false && $seedFile !== '') {
        if (!is_string($seedFile) || !is_readable($seedFile)) {
            throw new AppException(t('api.reset_scripts_missing'), 500);
        }
        $seedSql = @file_get_contents($seedFile);
        if (!is_string($seedSql)) {
            throw new AppException(t('api.reset_scripts_missing'), 500);
        }
    }

    $schemaStatements = split_sql_script($schemaSql);
    if ($schemaStatements === []) {
        throw new AppException(t('api.reset_scripts_missing'), 500);
    }
    $seedStatements = $seedSql !== null ? split_sql_script($seedSql) : [];

    // La copia se crea antes de cualquier cambio destructivo.
    $backup = create_database_backup($pdo, $backupDir);

    try {
        $pdo->exec('SET FOREIGN_KEY_CHECKS=0');

        foreach ($pdo->query('SHOW FULL TABLES')->fetchAll(PDO::FETCH_NUM) as $row) {
            $name = (string) ($row[0] ?? '');
            $type = strtoupper((string) ($row[1] ?? ''));
            if ($name === '') {
                continue;
            }
            if ($type === 'VIEW') {
                $pdo->exec('DROP VIEW IF EXISTS ' . quote_sql_identifier($name));
            } else {
                $pdo->exec('DROP TABLE IF EXISTS ' . quote_sql_identifier($name));
            }
        }

        foreach ($schemaStatements as $statement) {
            $pdo->exec($statement);
        }
        foreach ($seedStatements as $statement) {
            $pdo->exec($statement);
        }
    } catch (Throwable $e) {
        log_app('Error reiniciando BD tras la copia ' . $backup['name'] . ': ' . $e->getMessage());
        throw new AppException(t('api.reset_failed', ['file' => $backup['name']]), 500);
    } finally {
        try {
            $pdo->exec('SET FOREIGN_KEY_CHECKS=1');
        } catch (Throwable $ignored) {
        }
    }

    return [
        'backup' => $backup,
        'tables' => count($schemaStatements),
        'seeded' => $seedStatements !== [],
    ];
}
