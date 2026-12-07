import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { Miniflare } from 'miniflare';

const htmlHandling = [
  'auto-trailing-slash',
  'force-trailing-slash',
  'drop-trailing-slash',
  'none',
] as const;

const notFoundHandling = [
  'single-page-application',
  '404-page',
  'none',
] as const;

function oneOf<Value extends string>(
  values: readonly Value[],
  value: unknown,
): Value {
  const match = values.find((candidate) => candidate === value);

  if (!match) throw new Error('Unsupported static asset setting');

  return match;
}

const config: unknown = JSON.parse(
  readFileSync(new URL('./wrangler.json', import.meta.url), 'utf8'),
);

if (
  typeof config !== 'object' ||
  config === null ||
  !('assets' in config) ||
  typeof config.assets !== 'object' ||
  config.assets === null ||
  !('compatibility_date' in config) ||
  typeof config.compatibility_date !== 'string' ||
  !('directory' in config.assets) ||
  typeof config.assets.directory !== 'string' ||
  !('html_handling' in config.assets) ||
  !('not_found_handling' in config.assets)
) {
  throw new Error('Invalid static asset configuration');
}

const directory = fileURLToPath(
  new URL(`${config.assets.directory}/`, import.meta.url),
);

if (!existsSync(directory)) {
  throw new Error('Static export not found; build the web app first');
}

const port = Number(process.argv[2] ?? '8788');

if (process.argv.length > 3 || !Number.isInteger(port) || port < 1) {
  throw new Error('Expected an optional port number');
}

const worker = new Miniflare({
  assets: {
    assetConfig: {
      html_handling: oneOf(htmlHandling, config.assets.html_handling),
      not_found_handling: oneOf(
        notFoundHandling,
        config.assets.not_found_handling,
      ),
    },
    directory,
    routerConfig: { has_user_worker: false },
  },
  compatibilityDate: config.compatibility_date,
  host: '127.0.0.1',
  modules: true,
  port,
  script:
    'export default { fetch() { return new Response(null, { status: 404 }) } }',
});

await worker.ready;

console.info(`Static export served by workerd at http://127.0.0.1:${port}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void worker.dispose().then(() => process.exit(0));
  });
}
