import { describe, expect, test } from 'bun:test';
import { DEFAULT_SITE_ORIGIN, qrCodeUrl, qrSiteOrigin, typedUrl, urlHost } from '@/lib/qr/links';
import { QR_QUIET_ZONE, darkRuns, pngModulePixels, qrFileName, qrMatrix, qrPath, qrSvg } from '@/lib/qr/render';
import { buildQrPosterPdf } from '@/lib/qr/poster';

const TOKEN = 'AbCdEfGhIjKlMnOpQrSt_-';
const URL_ = `https://assetta.site/q/${TOKEN}`;

describe('qrSiteOrigin', () => {
  test.each([
    ['https://assetta.site', 'https://assetta.site'],
    ['https://assetta.site/', 'https://assetta.site'],
    ['  https://www.assetta.site/  ', 'https://www.assetta.site'],
  ])('%s is used as %s', (raw, expected) => {
    expect(qrSiteOrigin(raw)).toBe(expected);
  });

  test.each([
    undefined,
    '',
    'assetta.site',
    'http://assetta.site',
    'http://localhost:9002',
    'https://localhost:3000',
    'https://localhost',
    'https://app.localhost',
    'https://127.0.0.1',
    'https://192.168.1.20',
    'https://10.0.0.5',
    'https://172.20.1.1',
    'https://[::1]',
    'https://printer.local',
    'https://assetta.site:8443',
    'https://user:pass@assetta.site',
    'javascript:alert(1)',
  ])('%p never ends up in a printed code', (raw) => {
    expect(qrSiteOrigin(raw)).toBe(DEFAULT_SITE_ORIGIN);
  });

  test('links, typed addresses and hosts', () => {
    expect(qrCodeUrl(TOKEN, 'https://assetta.site')).toBe(URL_);
    expect(typedUrl(URL_)).toBe(`assetta.site/q/${TOKEN}`);
    expect(urlHost(URL_)).toBe('assetta.site');
    expect(urlHost('not a url')).toBe('assetta.site');
  });
});

/** A 7 by 7 finder pattern: dark outer ring, light ring, dark 3 by 3 centre. */
function isFinderAt(modules: boolean[][], x0: number, y0: number): boolean {
  for (let dy = 0; dy < 7; dy++) {
    for (let dx = 0; dx < 7; dx++) {
      const ring = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
      if (modules[y0 + dy][x0 + dx] !== (ring !== 2)) return false;
    }
  }
  return true;
}

describe('qrMatrix', () => {
  const matrix = qrMatrix(URL_);
  const inner = matrix.size - QR_QUIET_ZONE * 2;

  test('an assetta.site link fits version 4 at level Q, with the quiet zone', () => {
    expect(inner).toBe(33);
    expect(matrix.size).toBe(41);
    expect(matrix.modules).toHaveLength(41);
    expect(matrix.modules.every((row) => row.length === 41)).toBe(true);
  });

  test('the quiet zone is light on every side', () => {
    for (let i = 0; i < matrix.size; i++) {
      for (let q = 0; q < QR_QUIET_ZONE; q++) {
        expect(matrix.modules[q][i]).toBe(false);
        expect(matrix.modules[matrix.size - 1 - q][i]).toBe(false);
        expect(matrix.modules[i][q]).toBe(false);
        expect(matrix.modules[i][matrix.size - 1 - q]).toBe(false);
      }
    }
  });

  test('finder patterns sit in three corners and nothing covers the middle', () => {
    const q = QR_QUIET_ZONE;
    expect(isFinderAt(matrix.modules, q, q)).toBe(true);
    expect(isFinderAt(matrix.modules, q + inner - 7, q)).toBe(true);
    expect(isFinderAt(matrix.modules, q, q + inner - 7)).toBe(true);
    expect(isFinderAt(matrix.modules, q + inner - 7, q + inner - 7)).toBe(false);
  });

  test('the same link always gives the same code; a different one does not', () => {
    expect(qrMatrix(URL_).modules).toEqual(matrix.modules);
    expect(qrMatrix(qrCodeUrl('ZZZZZZZZZZZZZZZZZZZZZZ', 'https://assetta.site')).modules).not.toEqual(matrix.modules);
  });
});

describe('drawing', () => {
  const matrix = qrMatrix(URL_);

  test('runs cover exactly the dark modules', () => {
    const painted = matrix.modules.map((row) => row.map(() => false));
    for (const { x, y, length } of darkRuns(matrix)) {
      expect(length).toBeGreaterThan(0);
      for (let i = 0; i < length; i++) {
        expect(painted[y][x + i]).toBe(false);
        painted[y][x + i] = true;
      }
    }
    expect(painted).toEqual(matrix.modules);
  });

  test('the SVG is black on white, sized to the code, and escapes its title', () => {
    const svg = qrSvg(matrix, 'Scan to apply: <Sunrise & "Flats">');
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 41 41"')).toBe(true);
    expect(svg).toContain('<title>Scan to apply: &lt;Sunrise &amp; &quot;Flats&quot;&gt;</title>');
    expect(svg).toContain('fill="#FFFFFF"');
    expect(svg).toContain(`<path d="${qrPath(matrix)}" fill="#000000"/>`);
    expect(svg).not.toContain('<script');
  });

  test('PNG modules are whole pixels', () => {
    expect(pngModulePixels(matrix)).toBe(29);
    expect(pngModulePixels(matrix, 10)).toBe(1);
  });

  test('file names are safe and say what they are', () => {
    expect(qrFileName('apply', 'Sunrise Flats, Block B', 'poster')).toBe('assetta-apply-qr-poster-sunrise-flats-block-b.pdf');
    expect(qrFileName('report', 'Chéz Mwansa', 'png')).toBe('assetta-report-qr-chez-mwansa.png');
    expect(qrFileName('report', '../../etc/passwd', 'svg')).toBe('assetta-report-qr-etc-passwd.svg');
    expect(qrFileName('apply', '日本', 'png')).toBe('assetta-apply-qr.png');
  });
});

describe('buildQrPosterPdf', () => {
  test.each(['apply', 'report'] as const)('builds a one-page A4 %s poster', (type) => {
    const doc = buildQrPosterPdf({ type, url: URL_, propertyName: 'Sunrise Flats', propertyLocation: 'Kabulonga, Lusaka' });
    expect(doc.getNumberOfPages()).toBe(1);
    const { width, height } = doc.internal.pageSize;
    expect(Math.round(width)).toBe(210);
    expect(Math.round(height)).toBe(297);
    expect(doc.output().startsWith('%PDF-')).toBe(true);
  });

  test('long and non-Latin property names still fit on one page', () => {
    const doc = buildQrPosterPdf({
      type: 'report',
      url: URL_,
      propertyName: 'The Very Long Named Residential Estate of Greater Kabulonga and Surrounding Areas, Phase Two Extension 日本',
    });
    expect(doc.getNumberOfPages()).toBe(1);
  });
});
