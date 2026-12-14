import { globSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// `next build` on Windows writes the files the website loads before a link is followed, such as
// `__next.register.__PAGE__.txt`, as `__next.register\__PAGE__.txt`: it replaces only `/` by `.` in
// their names. The website then asks for files that do not exist. This gives them the names they
// have on Linux, where the deployed website is built and where this finds nothing to do.
const EXPORT_DIRECTORY = fileURLToPath(new URL('./out/', import.meta.url));

const SEGMENT_DIRECTORY_PATTERN = '**/__next.*/';

const NAME_SEPARATOR = '.';

const directories = globSync(SEGMENT_DIRECTORY_PATTERN, {
  cwd: EXPORT_DIRECTORY,
  withFileTypes: true,
})
  .filter((entry) => entry.isDirectory())
  .map((entry) => path.join(entry.parentPath, entry.name));

for (const directory of directories) {
  const parent = path.dirname(directory);

  for (const entry of globSync('**/*.txt', { cwd: directory })) {
    const name = [path.basename(directory), ...entry.split(path.sep)].join(NAME_SEPARATOR);

    renameSync(path.join(directory, entry), path.join(parent, name));
  }

  rmSync(directory, { recursive: true });
}
