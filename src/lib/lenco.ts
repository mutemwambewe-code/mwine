import crypto from 'crypto';

/**
 * Lenco signs webhooks with HMAC-SHA512, keyed by the SHA-256 hex digest of the
 * API token (not the token itself).
 * See https://lenco-api.readme.io/v2.0/reference/webhooks
 */
export function computeLencoSignature(payload: string, apiToken: string): string {
    const webhookHashKey = crypto.createHash('sha256').update(apiToken).digest('hex');
    return crypto.createHmac('sha512', webhookHashKey).update(payload).digest('hex');
}

function safeEqual(a: string, b: string): boolean {
    const aBuffer = Buffer.from(a);
    const bBuffer = Buffer.from(b);
    return aBuffer.length === bBuffer.length && crypto.timingSafeEqual(aBuffer, bBuffer);
}

/**
 * Checks a webhook signature against the raw request body. Lenco's Node sample
 * signs JSON.stringify(body), so the re-serialised form is accepted as well in
 * case it differs from the raw bytes. Both forms still require the signing key.
 */
export function isValidLencoSignature(
    rawBody: string,
    signature: string | null,
    apiToken: string
): boolean {
    if (!signature || !apiToken) return false;

    if (safeEqual(computeLencoSignature(rawBody, apiToken), signature)) return true;

    try {
        const reserialised = JSON.stringify(JSON.parse(rawBody));
        return safeEqual(computeLencoSignature(reserialised, apiToken), signature);
    } catch {
        return false;
    }
}
