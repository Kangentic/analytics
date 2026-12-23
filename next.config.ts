import 'dotenv/config';
import pkg from './package.json' with { type: 'json' };
import { getContentSecurityPolicy } from './src/lib/csp';

const TRACKER_SCRIPT = '/script.js';
const RECORDER_SCRIPT = '/recorder.js';

const isProd = process.env.NODE_ENV === 'production';
const isVercel = Boolean(process.env.VERCEL);

const apiUrl = process.env.API_URL || '';
const basePath = process.env.BASE_PATH || '';
const cloudMode = process.env.CLOUD_MODE || '';
const collectApiEndpoint = process.env.COLLECT_API_ENDPOINT || '';
const corsMaxAge = process.env.CORS_MAX_AGE || '';
const trackerScriptName = process.env.TRACKER_SCRIPT_NAME || '';
const trackerScriptURL = process.env.TRACKER_SCRIPT_URL || '';
// The image build passes the hash of the source it is built from, the one in the image's name.
const sourceHash = process.env.SOURCE_HASH || '';

function isRelativeUrl(url: string) {
  return Boolean(url && !/^https?:\/\//i.test(url));
}

function normalizePath(url: string) {
  return `/${url.replace(/^\/+|\/+$/g, '')}`;
}

const defaultHeaders = [
  {
    key: 'X-DNS-Prefetch-Control',
    value: 'on',
  },
  {
    key: 'Content-Security-Policy',
    value: getContentSecurityPolicy(),
  },
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff',
  },
  {
    // A page address holds the filters in use, so a link out of the dashboard does not carry it.
    key: 'Referrer-Policy',
    value: 'same-origin',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), geolocation=(), microphone=()',
  },
];

// Production is served over https only. A browser ignores this one over plain http.
if (isProd) {
  defaultHeaders.push({
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains',
  });
}

const trackerHeaders = [
  {
    key: 'Access-Control-Allow-Origin',
    value: '*',
  },
  {
    key: 'Cache-Control',
    value: 'public, max-age=86400, must-revalidate',
  },
];

const apiHeaders = [
  {
    key: 'Access-Control-Allow-Origin',
    value: '*',
  },
  {
    key: 'Access-Control-Allow-Headers',
    value: '*',
  },
  {
    key: 'Access-Control-Allow-Methods',
    value: 'GET, DELETE, POST, PUT, PATCH, OPTIONS',
  },
  {
    key: 'Access-Control-Max-Age',
    value: corsMaxAge || '86400',
  },
  {
    key: 'Cache-Control',
    value: 'no-cache',
  },
];

const headers = [
  {
    source: '/api/:path*',
    headers: apiHeaders,
  },
  {
    source: '/:path*',
    headers: defaultHeaders,
  },
];

if (isProd) {
  headers.push({
    source: TRACKER_SCRIPT,
    headers: trackerHeaders,
  });
  headers.push({
    source: RECORDER_SCRIPT,
    headers: trackerHeaders,
  });
}

const rewrites = [];

if (trackerScriptURL) {
  rewrites.push({
    source: TRACKER_SCRIPT,
    destination: trackerScriptURL,
  });
}

if (collectApiEndpoint) {
  headers.push({
    source: collectApiEndpoint,
    headers: apiHeaders,
  });

  rewrites.push({
    source: collectApiEndpoint,
    destination: '/api/send',
  });
}

if (isRelativeUrl(apiUrl)) {
  const normalizedApiUrl = normalizePath(apiUrl);

  if (normalizedApiUrl !== '/' && normalizedApiUrl !== '/api') {
    headers.push({
      source: `${normalizedApiUrl}/:path*`,
      headers: apiHeaders,
    });

    rewrites.push({
      source: `${normalizedApiUrl}/:path*`,
      destination: '/api/:path*',
    });
  }
}

// The dashboard moved from /insights to the root, and Umami's own pages are gone. All of these are
// temporary: a browser keeps a permanent redirect, and would still follow it after a rollback.
const redirects = [
  { source: '/insights/:app(website|desktop|mobile)', destination: '/:app' },
  { source: '/insights/:path*', destination: '/' },
  { source: '/settings/:path+', destination: '/settings' },
  { source: '/admin/:path*', destination: '/settings' },
  { source: '/boards/:path*', destination: '/' },
  { source: '/console/:path*', destination: '/' },
  { source: '/dashboard/:path*', destination: '/' },
  { source: '/links/:path*', destination: '/' },
  { source: '/pixels/:path*', destination: '/' },
  { source: '/share/:path*', destination: '/' },
  { source: '/sso/:path*', destination: '/' },
  { source: '/teams/:path*', destination: '/' },
  { source: '/websites/:path*', destination: '/' },
].map(redirect => ({ ...redirect, permanent: false }));

// Adding rewrites + headers for all alternative tracker script names.
if (trackerScriptName) {
  const names = trackerScriptName?.split(',').map(name => name.trim());

  if (names) {
    names.forEach(name => {
      const normalizedSource = `/${name.replace(/^\/+/, '')}`;

      rewrites.push({
        source: normalizedSource,
        destination: TRACKER_SCRIPT,
      });

      headers.push({
        source: normalizedSource,
        headers: trackerHeaders,
      });
    });
  }
}

if (isProd && cloudMode) {
  rewrites.push({
    source: '/script.js',
    destination: 'https://cloud.umami.is/script.js',
  });
}

/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: false,
  poweredByHeader: false,
  devIndicators: {
    position: 'bottom-right',
  },
  env: {
    basePath,
    currentVersion: [pkg.version, sourceHash].filter(Boolean).join('-'),
  },
  basePath,
  output: isVercel ? undefined : 'standalone',
  typescript: {
    ignoreBuildErrors: true,
  },
  experimental: {
    // src/app has no root layout of its own, so its 404 page is src/app/global-not-found.tsx, which
    // this flag turns on.
    globalNotFound: true,
    useTypeScriptCli: true,
  },
  async headers() {
    return headers;
  },
  async rewrites() {
    return rewrites;
  },
  async redirects() {
    return redirects;
  },
};
