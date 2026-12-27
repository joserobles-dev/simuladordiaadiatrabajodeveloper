<?php
declare(strict_types=1);

/**
 * Implementacion propia de TOTP (RFC 6238) y Base32 (RFC 4648) sin
 * dependencias externas. Compatible con aplicaciones de autenticacion.
 */

const TOTP_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32_encode(string $bytes): string
{
    $output = '';
    $buffer = 0;
    $bitsLeft = 0;
    $length = strlen($bytes);
    for ($i = 0; $i < $length; $i++) {
        $buffer = ($buffer << 8) | ord($bytes[$i]);
        $bitsLeft += 8;
        while ($bitsLeft >= 5) {
            $bitsLeft -= 5;
            $output .= TOTP_ALPHABET[($buffer >> $bitsLeft) & 31];
        }
    }
    if ($bitsLeft > 0) {
        $output .= TOTP_ALPHABET[($buffer << (5 - $bitsLeft)) & 31];
    }
    return $output;
}

function base32_decode(string $encoded): string
{
    $encoded = strtoupper(preg_replace('/\s+/', '', $encoded) ?? '');
    $encoded = rtrim($encoded, '=');
    $buffer = 0;
    $bitsLeft = 0;
    $output = '';
    $length = strlen($encoded);
    for ($i = 0; $i < $length; $i++) {
        $value = strpos(TOTP_ALPHABET, $encoded[$i]);
        if ($value === false) {
            throw new InvalidArgumentException('Secreto TOTP no valido.');
        }
        $buffer = ($buffer << 5) | $value;
        $bitsLeft += 5;
        if ($bitsLeft >= 8) {
            $bitsLeft -= 8;
            $output .= chr(($buffer >> $bitsLeft) & 0xFF);
        }
    }
    return $output;
}

function totp_generate_secret(int $bytes = 20): string
{
    return base32_encode(random_bytes($bytes));
}

function totp_hotp(string $secret, int $counter, int $digits = 6): ?string
{
    $key = base32_decode($secret);
    if ($key === '') {
        return null;
    }
    $binaryCounter = pack('N*', 0) . pack('N*', $counter);
    $hash = hash_hmac('sha1', $binaryCounter, $key, true);
    if (!is_string($hash) || strlen($hash) < 20) {
        return null;
    }
    $offset = ord($hash[19]) & 0x0F;
    $binary = ((ord($hash[$offset]) & 0x7F) << 24)
        | ((ord($hash[$offset + 1]) & 0xFF) << 16)
        | ((ord($hash[$offset + 2]) & 0xFF) << 8)
        | (ord($hash[$offset + 3]) & 0xFF);
    $otp = $binary % (10 ** $digits);
    return str_pad((string) $otp, $digits, '0', STR_PAD_LEFT);
}

/**
 * @return int|false contador que coincide, o false si el codigo no es valido
 */
function totp_verify(string $secret, string $code, ?int $timestamp = null, int $window = 1, int $period = 30): int|false
{
    $code = trim($code);
    if (preg_match('/^[0-9]{6}$/', $code) !== 1) {
        return false;
    }
    $timestamp = $timestamp ?? time();
    $counter = intdiv($timestamp, $period);
    for ($offset = -$window; $offset <= $window; $offset++) {
        $candidateCounter = $counter + $offset;
        if ($candidateCounter < 0) {
            continue;
        }
        $expected = totp_hotp($secret, $candidateCounter);
        if (is_string($expected) && hash_equals($expected, $code)) {
            return $candidateCounter;
        }
    }
    return false;
}

function totp_uri(string $issuer, string $account, string $secret, int $digits = 6, int $period = 30): string
{
    $label = rawurlencode($issuer) . ':' . rawurlencode($account);
    $query = http_build_query([
        'secret' => $secret,
        'issuer' => $issuer,
        'algorithm' => 'SHA1',
        'digits' => $digits,
        'period' => $period,
    ], '', '&', PHP_QUERY_RFC3986);
    return 'otpauth://totp/' . $label . '?' . $query;
}
