import type { NextConfig } from 'next';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';

const LOCAL_API_ORIGIN = 'http://127.0.0.1:8787';

const baseConfig: NextConfig = { agentRules: false };

// The deployed website is a static export. Only `next dev` forwards `/api` to the local API,
// so that the browser sees one origin, as it will when deployed.
export default function nextConfig(phase: string): NextConfig {
  if (phase !== PHASE_DEVELOPMENT_SERVER) {
    return { ...baseConfig, output: 'export' };
  }

  return {
    ...baseConfig,
    rewrites: () =>
      Promise.resolve([
        {
          destination: `${LOCAL_API_ORIGIN}/api/:path*`,
          source: '/api/:path*',
        },
      ]),
  };
}
