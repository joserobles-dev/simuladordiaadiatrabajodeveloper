<?php
declare(strict_types=1);

/**
 * Envio de correo configurable: mail() de PHP, SMTP con STARTTLS/SSL o
 * registro en archivo (util para desarrollo y pruebas). Sin dependencias.
 */

function app_public_url(): string
{
    $config = app_config();
    $configured = isset($config['public_url']) && is_string($config['public_url']) ? trim($config['public_url']) : '';
    if ($configured !== '') {
        return rtrim($configured, '/') . '/';
    }
    $scheme = is_https() ? 'https' : 'http';
    $host = (string) ($_SERVER['HTTP_HOST'] ?? 'localhost');
    $host = preg_replace('/[^A-Za-z0-9.\-:\[\]]/', '', $host) ?? 'localhost';
    if ($host === '') {
        $host = 'localhost';
    }
    return $scheme . '://' . $host . app_base_path();
}

function mail_clean_header(string $value): string
{
    return trim(str_replace(["\r", "\n"], '', $value));
}

function mail_is_configured(): bool
{
    $mail = app_config()['mail'] ?? [];
    if (($mail['enabled'] ?? false) !== true) {
        return false;
    }
    $transport = (string) ($mail['transport'] ?? 'mail');
    if ($transport === 'log') {
        return true;
    }
    if ($transport === 'smtp') {
        return trim((string) ($mail['host'] ?? '')) !== '';
    }
    return $transport === 'mail' && function_exists('mail');
}

/**
 * @return bool true si el transporte acepto el envio
 */
function send_app_mail(string $to, string $subject, string $body): bool
{
    $mail = app_config()['mail'] ?? [];
    if (($mail['enabled'] ?? false) !== true) {
        return false;
    }
    $to = mail_clean_header($to);
    $subject = mail_clean_header($subject);
    if (filter_var($to, FILTER_VALIDATE_EMAIL) === false) {
        return false;
    }
    $from = mail_clean_header((string) ($mail['from'] ?? 'no-reply@localhost'));
    if (filter_var($from, FILTER_VALIDATE_EMAIL) === false) {
        $from = 'no-reply@localhost';
    }
    $fromName = mail_clean_header((string) ($mail['from_name'] ?? ''));
    $transport = strtolower((string) ($mail['transport'] ?? 'mail'));

    if ($transport === 'log') {
        $file = isset($mail['log_file']) && is_string($mail['log_file']) && $mail['log_file'] !== ''
            ? $mail['log_file']
            : dirname(__DIR__) . '/storage/mail.log';
        $line = '[' . date('c') . "]\nTo: {$to}\nFrom: {$from}\nSubject: {$subject}\n\n{$body}\n" . str_repeat('-', 60) . "\n";
        $ok = @file_put_contents($file, $line, FILE_APPEND | LOCK_EX);
        if ($ok === false) {
            log_app('No se pudo escribir el correo en el registro local.');
            return false;
        }
        @chmod($file, 0600);
        return true;
    }

    if ($transport === 'smtp') {
        try {
            return smtp_send_message($mail, $from, $fromName, $to, $subject, $body);
        } catch (Throwable $e) {
            log_app('Error SMTP enviando correo: ' . $e->getMessage());
            return false;
        }
    }

    if (!function_exists('mail')) {
        return false;
    }
    $headers = [
        'From: ' . ($fromName !== '' ? '"' . str_replace('"', '', $fromName) . '" <' . $from . '>' : $from),
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: 8bit',
    ];
    return @mail($to, $subject, $body, implode("\r\n", $headers));
}

function smtp_read_response($socket): array
{
    $lines = [];
    $code = 0;
    while (($line = fgets($socket, 515)) !== false) {
        $line = rtrim($line, "\r\n");
        $lines[] = $line;
        if (preg_match('/^(\d{3})([ -]|$)/', $line, $m) === 1) {
            $code = (int) $m[1];
            if (($m[2] ?? ' ') !== '-') {
                break;
            }
        }
    }
    return [$code, implode("\n", $lines)];
}

function smtp_command($socket, string $command, array $expected): array
{
    if ($command !== '') {
        if (@fwrite($socket, $command . "\r\n") === false) {
            throw new RuntimeException('No se pudo escribir en el servidor SMTP.');
        }
    }
    [$code, $response] = smtp_read_response($socket);
    if (!in_array($code, $expected, true)) {
        throw new RuntimeException('Respuesta SMTP inesperada (' . $code . ').');
    }
    return [$code, $response];
}

function smtp_send_message(array $mail, string $from, string $fromName, string $to, string $subject, string $body): bool
{
    $host = trim((string) ($mail['host'] ?? ''));
    $port = max(1, (int) ($mail['port'] ?? 587));
    $encryption = strtolower((string) ($mail['encryption'] ?? 'tls'));
    $timeout = max(3, (int) ($mail['timeout'] ?? 10));
    if ($host === '' || !filter_var($to, FILTER_VALIDATE_EMAIL)) {
        return false;
    }
    $scheme = $encryption === 'ssl' ? 'ssl://' : 'tcp://';
    $socket = @stream_socket_client($scheme . $host . ':' . $port, $errno, $errstr, $timeout);
    if (!is_resource($socket)) {
        throw new RuntimeException('No se pudo conectar al servidor SMTP: ' . $errstr);
    }
    stream_set_timeout($socket, $timeout);

    $helo = (string) ($_SERVER['HTTP_HOST'] ?? 'localhost');
    $helo = preg_replace('/[^A-Za-z0-9.\-]/', '', $helo) ?: 'localhost';
    smtp_read_response($socket);
    smtp_command($socket, 'EHLO ' . $helo, [250]);
    if ($encryption === 'tls') {
        smtp_command($socket, 'STARTTLS', [220]);
        $crypto = STREAM_CRYPTO_METHOD_TLS_CLIENT;
        if (defined('STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT')) {
            $crypto |= STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT;
        }
        if (@stream_socket_enable_crypto($socket, true, $crypto) !== true) {
            throw new RuntimeException('No se pudo iniciar TLS con el servidor SMTP.');
        }
        smtp_command($socket, 'EHLO ' . $helo, [250]);
    }
    $username = (string) ($mail['username'] ?? '');
    $password = (string) ($mail['password'] ?? '');
    if ($username !== '') {
        smtp_command($socket, 'AUTH LOGIN', [334]);
        smtp_command($socket, base64_encode($username), [334]);
        smtp_command($socket, base64_encode($password), [235]);
    }
    smtp_command($socket, 'MAIL FROM:<' . $from . '>', [250]);
    smtp_command($socket, 'RCPT TO:<' . $to . '>', [250, 251]);
    smtp_command($socket, 'DATA', [354]);
    $headers = [
        'From: ' . ($fromName !== '' ? '"' . str_replace('"', '', $fromName) . '" <' . $from . '>' : $from),
        'To: <' . $to . '>',
        'Subject: ' . $subject,
        'Date: ' . date('r'),
        'Message-ID: <' . bin2hex(random_bytes(12)) . '@' . $helo . '>',
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=UTF-8',
        'Content-Transfer-Encoding: 8bit',
    ];
    $normalized = preg_replace("/\r\n|\r|\n/", "\r\n", $body) ?? $body;
    $data = implode("\r\n", $headers) . "\r\n\r\n" . $normalized;
    $data = preg_replace('/^\./m', '..', $data) ?? $data;
    if (@fwrite($socket, $data . "\r\n.\r\n") === false) {
        throw new RuntimeException('No se pudo enviar el cuerpo del correo.');
    }
    smtp_command($socket, '', [250]);
    smtp_command($socket, 'QUIT', [221]);
    @fclose($socket);
    return true;
}
