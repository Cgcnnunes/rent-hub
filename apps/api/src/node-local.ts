import {
  localDataPaths,
  migrateLocalData,
  queryLocalData,
  resetLocalData,
  seedLocalData,
  setUpLocalData,
} from './infrastructure/local/local-data.ts';
import { assertLocalEnvironment } from './infrastructure/local/local-environment.ts';

const ARGUMENT_OFFSET = 2;

const MIGRATE_COMMAND = 'migrate';

const QUERY_COMMAND = 'query';

const RESET_COMMAND = 'reset';

const SEED_COMMAND = 'seed';

const SETUP_COMMAND = 'setup';

const COMMANDS = [
  MIGRATE_COMMAND,
  QUERY_COMMAND,
  RESET_COMMAND,
  SEED_COMMAND,
  SETUP_COMMAND,
];

assertLocalEnvironment(process.env);

const [command, ...rest] = process.argv.slice(ARGUMENT_OFFSET);

const paths = localDataPaths();

const expectedArguments = command === QUERY_COMMAND ? 1 : 0;

if (rest.length !== expectedArguments) {
  throw new Error('Unexpected arguments for the local data command');
}

switch (command) {
  case MIGRATE_COMMAND:
    migrateLocalData(paths);

    console.info('Local database migrations applied.');

    break;
  case QUERY_COMMAND: {
    const rows = queryLocalData(paths, rest[0]);

    if (rows.length > 0) console.table(rows);
    else console.info('No rows.');

    break;
  }
  case RESET_COMMAND:
    resetLocalData(paths);

    console.info('Local database and file storage reset.');

    break;
  case SEED_COMMAND:
    seedLocalData(paths);

    console.info('Local synthetic data applied.');

    break;
  case SETUP_COMMAND:
    setUpLocalData(paths);

    console.info('Local database and file storage ready.');

    break;
  default:
    throw new Error(`Expected one of: ${COMMANDS.join(', ')}`);
}
