// Prints the built size of an MFE package's own JavaScript and of its telemetry shared unit.
//   node prototype/size.mjs <package dist> [more dists]
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

for (const dist of process.argv.slice(2)) {
  const files = readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name.endsWith('.js'))
    .map((f) => join(f.parentPath, f.name));
  const sum = (list) =>
    list.map((f) => readFileSync(f)).reduce((t, b) => ({ raw: t.raw + b.length, gzip: t.gzip + gzipSync(b, { level: 9 }).length }), { raw: 0, gzip: 0 });
  const own = files.filter((f) => !relative(dist, f).startsWith('shared'));
  const telemetry = files.filter((f) => relative(dist, f).includes('telemetry'));
  console.log(dist, existsSync(dist) ? '' : 'missing');
  console.log('  own chunks ', sum(own));
  console.log('  lifecycle  ', sum(own.filter((f) => f.includes('/lifecycle-'))));
  console.log('  telemetry  ', sum(telemetry), telemetry.map((f) => relative(dist, f)));
  console.log('  all js     ', sum(files));
}
