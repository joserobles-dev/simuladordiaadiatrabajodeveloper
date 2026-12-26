<?php
declare(strict_types=1);

/**
 * Genera un SQL de instalación completo para cdmon/phpMyAdmin:
 * esquema + sprint activo + cuenta docente superadministradora con hash real.
 *
 * Uso:
 *   php tools/make-install-sql.php \
 *     --name="Tu Nombre" \
 *     --email="tu-correo@dominio.com" \
 *     --password="una-contraseña-larga" \
 *     --sprint="Sprint 01" \
 *     --goal="Objetivo del aula" \
 *     --start=2026-09-01 --end=2026-09-15 \
 *     --output=cdmon-install.sql
 *
 * El archivo generado contiene un hash de contraseña y datos personales:
 * no lo subas a Git, impórtalo en phpMyAdmin y bórralo después.
 */

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

/**
 * @param list<string> $argv
 * @return array<string, string>
 */
function parse_cli_options(array $argv): array
{
    $options = [];
    foreach (array_slice($argv, 1) as $arg) {
        if (!str_starts_with($arg, '--')) {
            fwrite(STDERR, "Argumento no reconocido: {$arg}\n");
            exit(1);
        }
        $body = substr($arg, 2);
        $eq = strpos($body, '=');
        if ($eq === false) {
            $options[$body] = '1';
        } else {
            $options[substr($body, 0, $eq)] = substr($body, $eq + 1);
        }
    }
    return $options;
}

function usage(): void
{
    fwrite(STDERR, <<<TXT
Uso:
  php tools/make-install-sql.php --name="Docente" --email="docente@dominio.com" --password="..." --sprint="Sprint 01" [opciones]

Obligatorias:
  --name       Nombre visible de la cuenta docente superadministradora
  --email      Correo de acceso (será el usuario del login)
  --password   Contraseña en claro (mínimo 10 caracteres; se guarda solo como hash)
  --sprint     Nombre del sprint activo inicial

Opcionales:
  --goal       Objetivo del sprint
  --start      Fecha de inicio YYYY-MM-DD (por defecto hoy)
  --end        Fecha de fin YYYY-MM-DD (por defecto +14 días)
  --output     Archivo SQL de salida (por defecto cdmon-install.sql)

TXT);
    fwrite(STDERR, "\n");
}

function sql_string(string $value): string
{
    return "'" . str_replace(['\\', "'"], ['\\\\', "''"], $value) . "'";
}

function fail(string $message): never
{
    fwrite(STDERR, "ERROR: {$message}\n");
    exit(1);
}

$root = dirname(__DIR__);
$options = parse_cli_options($argv);

foreach (['name', 'email', 'password', 'sprint'] as $required) {
    if (!isset($options[$required]) || trim($options[$required]) === '') {
        usage();
        fail("Falta la opción obligatoria --{$required}.");
    }
}

$name = trim($options['name']);
$email = strtolower(trim($options['email']));
$password = $options['password'];
$sprintName = trim($options['sprint']);
$goal = isset($options['goal']) ? trim($options['goal']) : '';
$output = isset($options['output']) && trim($options['output']) !== ''
    ? $options['output']
    : 'cdmon-install.sql';

if (strlen($name) < 2 || strlen($name) > 100) {
    fail('El nombre debe tener entre 2 y 100 caracteres.');
}
if (strlen($email) > 160 || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
    fail('El correo no es válido.');
}
if (strlen($password) < 10 || strlen($password) > 200) {
    fail('La contraseña debe tener entre 10 y 200 caracteres.');
}
if (trim($password) === '') {
    fail('La contraseña no puede ser solo espacios.');
}
if (strlen($sprintName) < 2 || strlen($sprintName) > 100) {
    fail('El nombre del sprint debe tener entre 2 y 100 caracteres.');
}
if (strlen($goal) > 2000) {
    fail('El objetivo del sprint no puede superar 2000 caracteres.');
}

$today = new DateTimeImmutable('today');
$start = $today;
$end = $today->modify('+14 days');
if (isset($options['start']) && $options['start'] !== '') {
    $parsed = DateTimeImmutable::createFromFormat('!Y-m-d', $options['start']);
    if ($parsed === false || $parsed->format('Y-m-d') !== $options['start']) {
        fail('La fecha de inicio debe tener el formato YYYY-MM-DD.');
    }
    $start = $parsed;
}
if (isset($options['end']) && $options['end'] !== '') {
    $parsed = DateTimeImmutable::createFromFormat('!Y-m-d', $options['end']);
    if ($parsed === false || $parsed->format('Y-m-d') !== $options['end']) {
        fail('La fecha de fin debe tener el formato YYYY-MM-DD.');
    }
    $end = $parsed;
}
if ($end < $start) {
    fail('La fecha de fin no puede ser anterior a la de inicio.');
}

$schemaFile = $root . '/app/sql/schema.sql';
$schema = is_file($schemaFile) ? file_get_contents($schemaFile) : false;
if (!is_string($schema) || trim($schema) === '') {
    fail('No se puede leer app/sql/schema.sql.');
}

$hash = password_hash($password, PASSWORD_DEFAULT);
if (!is_string($hash)) {
    fail('No se pudo generar el hash de la contraseña.');
}

$sql = "-- Simulador de Equipo Fullstack - instalación para cdmon/phpMyAdmin\n"
    . "-- Generada: " . date('c') . "\n"
    . "-- Incluye: esquema, cuenta docente superadministradora y sprint activo.\n"
    . "-- Contiene un hash de contraseña: no la subas a Git y bórrala tras importarla.\n\n"
    . "SET NAMES utf8mb4;\n\n"
    . $schema . "\n\n"
    . "START TRANSACTION;\n"
    . "INSERT INTO users (name, email, password_hash, sprint_role, is_superadmin, learning_mode, mode_locked_by_teacher, assistant_enabled, daily_step)\n"
    . "VALUES ("
    . sql_string($name) . ", "
    . sql_string($email) . ", "
    . sql_string($hash) . ", "
    . "'teacher', 1, 'free', 0, 1, 'daily');\n"
    . "INSERT INTO sprints (name, goal, starts_on, ends_on, status)\n"
    . "VALUES ("
    . sql_string($sprintName) . ", "
    . ($goal === '' ? 'NULL' : sql_string($goal)) . ", "
    . sql_string($start->format('Y-m-d')) . ", "
    . sql_string($end->format('Y-m-d')) . ", 'active');\n"
    . "COMMIT;\n";

$target = str_starts_with($output, DIRECTORY_SEPARATOR) || preg_match('/^[A-Za-z]:[\\\\\/]/', $output) === 1
    ? $output
    : (getcwd() ?: $root) . DIRECTORY_SEPARATOR . $output;

if (@file_put_contents($target, $sql) === false) {
    fail("No se pudo escribir {$target}.");
}
@chmod($target, 0600);

echo "SQL generado en: {$target}\n";
echo "Importa ese archivo en phpMyAdmin y bórralo después. Cuenta: {$email} (docente superadministradora).\n";
