# Environment Configuration

## Status

One optional safeguard variable is implemented. No provider bindings, secrets, or other application environment variables have been defined yet. Extend the inventory with each application and infrastructure adapter; do not guess variable names in active setup instructions.

## Inventory

| Name           | Purpose                                                                                                                                          | Required | Environment scope             | Safe example | Configured in                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | ----------------------------- | ------------ | ----------------------------- |
| `RENT_HUB_ENV` | Safeguard for local work: the local data commands, the local Node API server, and the API tests stop when it is set to any value except `local`. | No       | Local development and CI only | `local`      | The developer's shell, if set |

`RENT_HUB_ENV` does not select resources. Local data locations are fixed inside `apps/api/.local/`, and the local commands accept no paths, credentials, or provider bindings. The Worker entry point does not read the variable. Names for TEST and PROD, and any checks in deployed environments, remain to be defined with the environment resources.

## Separation

TEST and PROD must use separate configuration and credentials, including:

- Database and storage bindings.
- Authentication/signing secrets.
- API credentials.
- Email credentials.
- Environment-specific URLs and feature configuration.

Local development must use local/test resources and must not require PROD credentials.

## Secret handling

- Commit only documented variable names and safe placeholder examples.
- Never commit secret values, `.env` files, production credentials, or private keys.
- Supply secrets through the environment's secret manager; do not print them in logs.
- Rotate credentials without changing application/domain code.

## Documentation requirement

When configuration is implemented, maintain a table for each variable containing its name, purpose, required/optional status, environment scope, safe example (if applicable), and the place where its value is configured. Keep values out of the documentation.
