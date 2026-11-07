// Server-only. Do not re-export this from a 'use server' file: anything exported
// from one becomes a publicly callable endpoint.

const TIMEOUT_MS = 20_000;

export type VsdcResponse<T = Record<string, unknown>> = {
    resultCd: string;
    resultMsg: string;
    data: T | null;
};

/**
 * The VSDC is a Java service that ZRA issues to each taxpayer, so its address
 * comes only from the server environment and is never accepted from a client.
 * Plain HTTP would expose fiscal traffic, so production requires HTTPS.
 */
function baseUrl(): string | null {
    const url = process.env.ZRA_VSDC_BASE_URL?.replace(/\/+$/, '');
    if (!url) return null;
    if (process.env.NODE_ENV === 'production' && !url.startsWith('https://')) return null;
    return url;
}

export function isVsdcConfigured(): boolean {
    return baseUrl() !== null;
}

/** Posts to the VSDC. A failure to reach it is reported rather than thrown. */
export async function vsdcPost<T = Record<string, unknown>>(path: string, body: unknown): Promise<VsdcResponse<T>> {
    const url = baseUrl();
    if (!url) return { resultCd: 'offline', resultMsg: 'Smart Invoice is not configured.', data: null };

    const token = process.env.ZRA_VSDC_PROXY_TOKEN;

    try {
        const response = await fetch(`${url}${path}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(TIMEOUT_MS),
            cache: 'no-store',
        });

        const json = await response.json().catch(() => null);
        if (!json?.resultCd) {
            return { resultCd: 'offline', resultMsg: `The VSDC returned HTTP ${response.status}.`, data: null };
        }

        return { resultCd: String(json.resultCd), resultMsg: String(json.resultMsg ?? ''), data: json.data ?? null };
    } catch (error) {
        console.error(`[VSDC] ${path} failed:`, error);
        return { resultCd: 'offline', resultMsg: 'Could not reach the VSDC.', data: null };
    }
}
