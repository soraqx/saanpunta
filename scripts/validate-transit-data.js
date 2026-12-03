import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseTransitFiles } from '../src/transit-data.js';

const dataDirectory = resolve('public/data/transit');
const filenames = [
  'routes.json',
  'patterns.json',
  'boarding-points.json',
  'shapes.geojson',
];
const contents = Object.fromEntries(
  await Promise.all(
    filenames.map(async (filename) => [
      filename,
      await readFile(resolve(dataDirectory, filename), 'utf8'),
    ]),
  ),
);

try {
  const { warnings } = parseTransitFiles(contents);
  for (const warning of warnings) console.warn(`Transit data warning: ${warning}`);
  console.log('Transit source data is valid.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
