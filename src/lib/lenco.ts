import crypto from 'crypto';

/**
 * Lenco signs webhooks with HMAC-SHA512 using a webhook hash key, which is the
 * SHA-256 hex digest of the API token.
 * See https://lenco-api.readme.io/v2.0/reference/webhooks
 */
export function deriveLencoHashKey(apiToken: string): string {
    return crypto.createHash('sha256').update(apiToken).digest('hex');
}

export function computeLencoSignature(payload: string, hashKey: string): string {
    return crypto.createHmac('sha512', hashKey).update(payload).digest('hex');
}

/**
 * The keys a webhook may be signed with: the key shown in the Lenco dashboard
 * if it has been configured, and the one derived from the API token.
 */
export function getLencoWebhookKeys(env: {
    LENCO_WEBHOOK_SIGNATURE_KEY?: string;
    LENCO_SECRET_KEY?: string;
}): string[] {
    const keys: string[] = [];
    if (env.LENCO_WEBHOOK_SIGNATURE_KEY) keys.push(env.LENCO_WEBHOOK_SIGNATURE_KEY.trim());
    if (env.LENCO_SECRET_KEY) keys.push(deriveLencoHashKey(env.LENCO_SECRET_KEY));
    return keys;
}

function safeEqual(a: string, b: string): boolean {
    const aBuffer = Buffer.from(a);
    const bBuffer = Buffer.from(b);
    return aBuffer.length === bBuffer.length && crypto.timingSafeEqual(aBuffer, bBuffer);
}

/**
 * Checks a webhook signature against the raw request body. Lenco's Node sample
 * signs JSON.stringify(body), so the re-serialised form is accepted as well in
 * case it differs from the raw bytes. Both forms still require a signing key.
 */
export function isValidLencoSignature(
    rawBody: string,
    signature: string | null,
    hashKeys: string[]
): boolean {
    if (!signature) return false;

    const payloads = [rawBody];
    try {
        payloads.push(JSON.stringify(JSON.parse(rawBody)));
    } catch {
        // Not JSON, so only the raw form can match.
    }

    return hashKeys.some(
        (key) =>
            key.length > 0 &&
            payloads.some((payload) => safeEqual(computeLencoSignature(payload, key), signature))
    );
}
