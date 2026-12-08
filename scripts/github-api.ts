const DEFAULT_API_URL = 'https://api.github.com';

const API_VERSION = '2022-11-28';

export type JsonObject = Record<string, unknown>;

export function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function requiredEnvironment(name: string): string {
  const value = process.env[name];

  if (!value) throw new Error(`${name} is required.`);

  return value;
}

export async function githubJson(pathname: string): Promise<unknown> {
  const base = process.env.GITHUB_API_URL ?? DEFAULT_API_URL;

  const repository = requiredEnvironment('GITHUB_REPOSITORY');

  const response = await fetch(`${base}/repos/${repository}${pathname}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${requiredEnvironment('GITHUB_TOKEN')}`,
      'X-GitHub-Api-Version': API_VERSION,
    },
  });

  if (!response.ok) {
    throw new Error(`GitHub answered ${response.status} for ${pathname}.`);
  }

  return response.json();
}
