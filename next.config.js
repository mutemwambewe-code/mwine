
/**
 * Headers for pages whose URL holds a token: never send the URL on to other
 * sites, never index them, and never show them inside another site's frame.
 * The pages are dynamic, so Next.js already marks them no-store.
 */
const tokenPageHeaders = (referrer) => [
  { key: 'Referrer-Policy', value: referrer },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
];

// public/sw.js is hand-written (offline pages and caching rules for token pages).
// Do not wrap nextConfig with @ducanh2912/next-pwa: leaving it off avoids overwriting
// public/sw.js and allows Next.js Turbopack to run without a custom webpack wrapper.

/** @type {import('next').NextConfig} */
const nextConfig = {
  /* config options here */
  poweredByHeader: false,
  // Load jsPDF with Node's require on the server, so it uses its Node build when
  // generating PDF copies of emails, not the browser build.
  serverExternalPackages: ['jspdf'],
  experimental: {
    optimizePackageImports: ['lucide-react', 'date-fns', 'recharts'],
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'picsum.photos',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
    ],
  },
  // Adding headers to allow service worker registration
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Service-Worker-Allowed',
            value: '/',
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
      // Pages reached by a secret token in the URL (QR codes, report tracking).
      // Later rules override the one above for the same header.
      // QR pages send their origin only, never the path that holds the token:
      // the Turnstile bot check on their forms needs to know which site it is on.
      // The service worker is checked for updates on every visit, so fixes reach phones quickly.
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }] },
      { source: '/q/:path*', headers: tokenPageHeaders('strict-origin') },
      { source: '/track/:path*', headers: tokenPageHeaders('no-referrer') },
    ];
  },
};

module.exports = nextConfig;
