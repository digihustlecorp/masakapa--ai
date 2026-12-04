import { build } from 'esbuild';
import fs from 'fs';
import path from 'path';

const outDir = path.resolve(process.cwd(), 'server-dist');
fs.mkdirSync(outDir, { recursive: true });

const entries = [
  {
    in: 'server/services/accountRequestHandler.ts',
    out: path.join(outDir, 'accountRequestHandler.mjs'),
  },
  {
    in: 'server/services/adminRequestHandler.ts',
    out: path.join(outDir, 'adminRequestHandler.mjs'),
  },
  {
    in: 'server/services/recipeRequestHandler.ts',
    out: path.join(outDir, 'recipeRequestHandler.mjs'),
  },
  {
    in: 'server/utils/httpResponse.ts',
    out: path.join(outDir, 'httpResponse.mjs'),
  },
];

await Promise.all(
  entries.map((entry) =>
    build({
      entryPoints: [entry.in],
      outfile: entry.out,
      bundle: true,
      platform: 'node',
      target: 'node20',
      format: 'esm',
      packages: 'external',
      sourcemap: false,
      minify: false,
      logLevel: 'silent',
    })
  )
);

console.log(`Built ${entries.length} Vercel API handler bundles into server-dist/`);
