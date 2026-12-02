import { imageHosts } from './image-hosts.config.mjs';

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Public source maps would hand the full client source to anyone; keep them off in production.
  productionBrowserSourceMaps: false,
  distDir: process.env.DIST_DIR || '.next',
  allowedDevOrigins: ['precobr1178.builtwithrocket.new', '*.builtwithrocket.new'],

  typescript: {
    // Type errors now fail the build (was true; hid real bugs such as the previsao-precos chart crash).
    // The tree is currently clean (tsc --noEmit = 0 errors).
    ignoreBuildErrors: false,
  },

  eslint: {
    // Lint errors now fail the build (0 errors today; ~360 warnings stay visible). Was true while the tree had ~5.5k errors.
    ignoreDuringBuilds: false,
  },

  images: {
    remotePatterns: imageHosts,
    minimumCacheTTL: 60,
    qualities: [75, 85, 100],
  },

  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },

  webpack(config, { dev }) {
if (dev) {
  config.module.rules.push({
    test: /\.(jsx|tsx)$/,
    exclude: [/node_modules/],
    use: [{
      loader: '@dhiwise/component-tagger/nextLoader',
    }],
  });
  const ignoredPaths = (process.env.WATCH_IGNORED_PATHS || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  config.watchOptions = {
    ignored: ignoredPaths.length
      ? ignoredPaths.map((p) => `**/${p.replace(/^\/+|\/+$/g, '')}/**`)
      : undefined,
  };
}

    return config;
  }
};
export default nextConfig;