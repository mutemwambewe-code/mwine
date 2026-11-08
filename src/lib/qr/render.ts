/**
 * Turns a QR code link into modules (the black and white squares) for the
 * manager's preview, the SVG and PNG downloads and the PDF poster. Pure: no DOM
 * and no Node-only APIs.
 *
 * Encoding uses uqr, a dependency-free port of Project Nayuki's QR Code
 * generator.
 */
import { encode } from 'uqr';
import { escapeHtml } from '@/lib/html';

/**
 * Level Q restores up to about a quarter of a damaged or dirty code, and an
 * assetta.site link still fits in a 33 by 33 code at this level.
 */
export const QR_ERROR_CORRECTION = 'Q' as const;

/** The light margin the QR standard requires on every side, in modules. */
export const QR_QUIET_ZONE = 4;

/** A printed code should be at least this wide (in mm) to scan reliably. */
export const QR_MIN_PRINT_MM = 30;

export type QrMatrix = {
  /** Modules per side, including the quiet zone. */
  size: number;
  /** modules[y][x] is true for a dark module. */
  modules: boolean[][];
};

export function qrMatrix(text: string): QrMatrix {
  const { size, data } = encode(text, { ecc: QR_ERROR_CORRECTION, border: QR_QUIET_ZONE });
  return { size, modules: data };
}

export type QrRun = { x: number; y: number; length: number };

/**
 * Dark modules joined into horizontal runs, so a code is drawn with a few
 * hundred rectangles rather than one per module.
 */
export function darkRuns({ size, modules }: QrMatrix): QrRun[] {
  const runs: QrRun[] = [];
  for (let y = 0; y < size; y++) {
    let x = 0;
    while (x < size) {
      if (!modules[y][x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < size && modules[y][x]) x++;
      runs.push({ x: start, y, length: x - start });
    }
  }
  return runs;
}

/** An SVG path of the dark modules, one unit per module. */
export function qrPath(matrix: QrMatrix): string {
  return darkRuns(matrix)
    .map(({ x, y, length }) => `M${x} ${y}h${length}v1h-${length}z`)
    .join('');
}

/** A standalone SVG file: black on white, with the quiet zone included. */
export function qrSvg(matrix: QrMatrix, title?: string): string {
  const { size } = matrix;
  const label = title ? `<title>${escapeHtml(title)}</title>` : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size * 16}" height="${size * 16}" shape-rendering="crispEdges">` +
    `${label}<rect width="${size}" height="${size}" fill="#FFFFFF"/><path d="${qrPath(matrix)}" fill="#000000"/></svg>`
  );
}

/** Pixels per module for a PNG of about `targetPx` wide: whole pixels keep the edges sharp. */
export function pngModulePixels(matrix: QrMatrix, targetPx = 1200): number {
  return Math.max(1, Math.floor(targetPx / matrix.size));
}

/** Download names such as assetta-apply-qr-poster-sunrise-flats.pdf. */
export function qrFileName(type: 'apply' | 'report', propertyName: string, kind: 'poster' | 'png' | 'svg'): string {
  const slug = propertyName
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  const base = `assetta-${type}-qr${kind === 'poster' ? '-poster' : ''}${slug ? `-${slug}` : ''}`;
  return `${base}.${kind === 'poster' ? 'pdf' : kind}`;
}
