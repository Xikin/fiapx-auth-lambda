// Gera dist/lambda.zip (handler + autorizador) e dist/servidor-local.mjs (Docker Compose).
// `node scripts/empacotar.mjs local` gera só o servidor local (usado no Dockerfile).
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, statSync, utimesSync } from 'node:fs';
import { build } from 'esbuild';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/lambda', { recursive: true });

const comum = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  minify: true,
  sourcemap: false,
  legalComments: 'none',
  // Algumas dependências do AWS SDK ainda usam `require` dinâmico.
  banner: { js: "import{createRequire}from'module';const require=createRequire(import.meta.url);" },
};

await build({
  ...comum,
  entryPoints: ['src/local/servidor.ts'],
  outfile: 'dist/servidor-local.mjs',
});
if (process.argv[2] === 'local') process.exit(0);
await build({ ...comum, entryPoints: ['src/handler.ts'], outfile: 'dist/lambda/index.mjs' });

// Data fixa e `-X` (sem dono nem carimbos extras): o mesmo código gera o mesmo zip,
// e o Terraform só atualiza a função quando o código muda de verdade.
const DATA_FIXA = new Date('2026-01-01T00:00:00Z');
utimesSync('dist/lambda/index.mjs', DATA_FIXA, DATA_FIXA);
execFileSync('zip', ['-qX', '../lambda.zip', 'index.mjs'], { cwd: 'dist/lambda' });
const kb = (f) => `${Math.round(statSync(f).size / 1024)} KB`;
console.log(
  `dist/lambda.zip: ${kb('dist/lambda.zip')} | dist/servidor-local.mjs: ${kb('dist/servidor-local.mjs')}`,
);
