export function assertLocalEnvironment(
  environment: Record<string, string | undefined>,
): void {
  const name = environment.RENT_HUB_ENV;

  if (name !== undefined && name !== 'local') {
    throw new Error(
      'Local commands and tests only run when RENT_HUB_ENV is unset or "local"',
    );
  }
}
