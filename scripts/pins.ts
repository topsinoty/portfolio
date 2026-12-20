import { install } from '../packages/pkgm/src/index.ts';
import { preparePackages } from './tooling/index.ts';

const { archive, build, browser } = await preparePackages(process.argv.includes('--write'));
const offline = () => {
  throw new Error('Artifact missing from local archive');
};
for (const lock of [build, browser]) {
  const installation = await install(lock, archive, offline);
  console.log(lock.kind, installation.artifacts.size, 'verified artifacts');
}
