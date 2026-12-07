import {
  localDataPaths,
  migrateLocalData,
  queryLocalData,
  resetLocalData,
  seedLocalData,
  setUpLocalData,
} from './infrastructure/local/local-data.ts';
import { assertLocalEnvironment } from './infrastructure/local/local-environment.ts';

assertLocalEnvironment(process.env);

const [command, ...rest] = process.argv.slice(2);
const paths = localDataPaths();

if (command === 'query' ? rest.length !== 1 : rest.length !== 0) {
  throw new Error('Unexpected arguments for the local data command');
}

switch (command) {
  case 'migrate':
    migrateLocalData(paths);
    console.info('Local database migrations applied.');
    break;
  case 'query': {
    const rows = queryLocalData(paths, rest[0]);

    if (rows.length > 0) console.table(rows);
    else console.info('No rows.');

    break;
  }
  case 'reset':
    resetLocalData(paths);
    console.info('Local database and file storage reset.');
    break;
  case 'seed':
    seedLocalData(paths);
    console.info('Local synthetic data applied.');
    break;
  case 'setup':
    setUpLocalData(paths);
    console.info('Local database and file storage ready.');
    break;
  default:
    throw new Error('Expected one of: migrate, query, reset, seed, setup');
}
