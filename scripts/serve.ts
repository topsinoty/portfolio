import { folder, staticServer } from './tooling/index.ts';
const server = staticServer(await folder('dist'));
const port = Number(process.env['PORT'] ?? 4390);
server.listen(port, '127.0.0.1', () => {
  console.log('CV available at http://127.0.0.1:' + String(port));
});
