const ENVIRONMENT_VARIABLE = 'RENT_HUB_ENV';

const LOCAL_ENVIRONMENT = 'local';

export function assertLocalEnvironment(
  environment: Record<string, string | undefined>,
): void {
  const name = environment[ENVIRONMENT_VARIABLE];

  if (name !== undefined && name !== LOCAL_ENVIRONMENT) {
    throw new Error(
      `Local commands and tests only run when ${ENVIRONMENT_VARIABLE} is unset or "${LOCAL_ENVIRONMENT}"`,
    );
  }
}
