/**
 * Custom invoice branding model, sanitiser, and WCAG contrast helper.
 *
 * Security rules:
 * - Only PNG and JPEG base64 data URLs are accepted (never SVG or external URLs),
 *   preventing script injection or SSRF in emails and PDFs.
 * - Accent colours are validated as `#RRGGBB` and darkened automatically if their
 *   contrast against white falls below 3.5:1 so headings and totals stay readable.
 */

export const MAX_LOGO_DATA_URL_LENGTH = 160_000;
export const MAX_RAW_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB raw upload before client resize

export const BRANDING_ACCENT_PRESETS = [
  { label: 'Mwine Navy', hex: '#00144A' },
  { label: 'Copper Orange', hex: '#C2410C' },
  { label: 'Zambezi Teal', hex: '#0F766E' },
  { label: 'Forest Green', hex: '#166534' },
  { label: 'Royal Slate', hex: '#1E3A8A' },
  { label: 'Burgundy', hex: '#881337' },
] as const;

export type LogoPosition = 'left' | 'right';

export type InvoiceBranding = {
  enabled: boolean;
  /** Safe base64 PNG/JPEG data URL, or empty string for default Mwine wordmark. */
  logoDataUrl: string;
  logoPosition: LogoPosition;
  /** Validated `#RRGGBB` colour adjusted for readable contrast on white. */
  accentColor: string;
  businessName: string;
  businessAddress: string;
  businessPhone: string;
  businessEmail: string;
  footerText: string;
};

export const DEFAULT_INVOICE_BRANDING: InvoiceBranding = {
  enabled: false,
  logoDataUrl: '',
  logoPosition: 'left',
  accentColor: '#00144A',
  businessName: '',
  businessAddress: '',
  businessPhone: '',
  businessEmail: '',
  footerText: '',
};

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const SAFE_RASTER_DATA_URL_RE = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;

function cleanLine(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function srgbChannelToLinear(c8: number): number {
  const c = c8 / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  return 0.2126 * srgbChannelToLinear(r) + 0.7152 * srgbChannelToLinear(g) + 0.0722 * srgbChannelToLinear(b);
}

/** Contrast ratio against pure white (#FFFFFF, luminance 1.0). */
export function contrastAgainstWhite(hex: string): number {
  const lum = relativeLuminance(hex);
  return 1.05 / (lum + 0.05);
}

/**
 * Ensures an accent colour stays readable on a white invoice sheet (minimum 3.5:1
 * contrast for bold headings and totals). Darkens overly bright colours smoothly.
 */
export function ensureReadableAccentColor(raw: unknown): string {
  if (typeof raw !== 'string' || !HEX_COLOR_RE.test(raw.trim())) {
    return DEFAULT_INVOICE_BRANDING.accentColor;
  }
  let r = Number.parseInt(raw.trim().slice(1, 3), 16);
  let g = Number.parseInt(raw.trim().slice(3, 5), 16);
  let b = Number.parseInt(raw.trim().slice(5, 7), 16);

  const toHex = (cr: number, cg: number, cb: number) =>
    `#${[cr, cg, cb].map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();

  let candidate = toHex(r, g, b);
  let guard = 0;
  while (contrastAgainstWhite(candidate) < 3.5 && guard < 25) {
    r *= 0.86;
    g *= 0.86;
    b *= 0.86;
    candidate = toHex(r, g, b);
    guard++;
  }
  return candidate;
}

export function isValidLogoDataUrl(value: unknown): boolean {
  if (typeof value !== 'string' || value.length === 0) return true;
  if (value.length > MAX_LOGO_DATA_URL_LENGTH) return false;
  return SAFE_RASTER_DATA_URL_RE.test(value);
}

export function sanitizeInvoiceBranding(input: unknown): InvoiceBranding {
  if (!input || typeof input !== 'object') return { ...DEFAULT_INVOICE_BRANDING };
  const raw = input as Partial<InvoiceBranding>;

  const logoDataUrl =
    typeof raw.logoDataUrl === 'string' && isValidLogoDataUrl(raw.logoDataUrl) ? raw.logoDataUrl : '';
  const logoPosition: LogoPosition = raw.logoPosition === 'right' ? 'right' : 'left';
  const accentColor = ensureReadableAccentColor(raw.accentColor);
  const businessEmail = cleanLine(raw.businessEmail, 120);

  return {
    enabled: Boolean(raw.enabled),
    logoDataUrl,
    logoPosition,
    accentColor,
    businessName: cleanLine(raw.businessName, 80),
    businessAddress: cleanLine(raw.businessAddress, 140),
    businessPhone: cleanLine(raw.businessPhone, 40),
    businessEmail: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(businessEmail) ? businessEmail : '',
    footerText: cleanLine(raw.footerText, 180),
  };
}

export function activeInvoiceBranding(branding: InvoiceBranding | null | undefined): InvoiceBranding | null {
  if (!branding || !branding.enabled) return null;
  return sanitizeInvoiceBranding(branding);
}
