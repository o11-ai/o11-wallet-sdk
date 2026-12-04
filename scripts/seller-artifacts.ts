import { posix } from 'node:path';
// The public repository runs an exact copy of this file. Import only Node modules and files that export.ts also publishes.
import { archiveDigest, readArchive } from './artifacts';

/** @o11/seller lives in the public repository's seller/ folder and is published from the same workflow as @o11/sdk. */
export const sellerPackageName = '@o11/seller';
export const sellerDirectory = 'seller';
export const sellerRepository = 'git+https://github.com/o11-ai/o11-wallet-sdk.git';
/** Every module gets types. index, testing and check are also built as JavaScript: the two entry points and the test command. */
export const sellerModules = ['bytes', 'contract', 'errors', 'index', 'memory-store', 'messages', 'operations', 'pass', 'seller', 'store',
  'test-request', 'test-seller', 'testing'] as const;
export const sellerEntries = ['index', 'testing', 'check'] as const;
export const sellerExamples = ['examples/javascript/seller.js', 'examples/python/seller.py', 'examples/python/o11_rules.py'] as const;
export const sellerReviewedFiles = ['package.json', 'README.md', 'LICENSE', 'openapi.yaml',
  ...sellerEntries.map(name => `dist/${name}.js`), ...sellerModules.map(name => `dist/${name}.d.ts`), ...sellerExamples];
export const sellerExecutables = ['dist/check.js'];
export const sellerCommand = 'o11-seller-check';
/** The only packages the shipped code may import. Node built-ins are for the test command only. */
const sellerDependencies = ['jose', 'zod'];
const commandBuiltins = ['node:http', 'node:util'];

type Manifest = {
  name?: string; version?: string; private?: boolean; type?: string; license?: string; sideEffects?: boolean;
  repository?: { url?: string; directory?: string }; bin?: Record<string, string>; scripts?: Record<string, string>;
  dependencies?: Record<string, string>; devDependencies?: Record<string, string>; peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>; exports?: Record<string, string | Record<string, string>>;
};

/** Built files import only the reviewed packages, and every relative import names a shipped file. */
function inspectImports(files: Map<string, Uint8Array>) {
  for (const [path, content] of files) {
    if (!path.startsWith('dist/')) continue;
    const source = Buffer.from(content).toString('utf8'), types = path.endsWith('.d.ts');
    for (const match of source.matchAll(/(?:from\s*|import\s*\(\s*|import\s*)["']([^"']+)["']/g)) {
      const specifier = match[1]!;
      if (specifier.startsWith('.')) {
        const target = posix.normalize(posix.join(posix.dirname(path), specifier));
        if (!target.endsWith('.js') || !files.has(types ? `${target.slice(0, -3)}.d.ts` : target))
          throw new Error(`Seller file imports a file the package does not ship: ${path}: ${specifier}`);
        continue;
      }
      const name = specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]!;
      if (!sellerDependencies.includes(name) && !(path === 'dist/check.js' && commandBuiltins.includes(specifier)))
        throw new Error(`Seller file imports an unreviewed package: ${path}: ${specifier}`);
    }
  }
}

/** The exact files, a public identity and plain JavaScript entry points with their own types. */
export function inspectSellerArchive(bytes: Uint8Array, version: string) {
  const files = readArchive(bytes, sellerReviewedFiles);
  inspectImports(files);
  const manifest = JSON.parse(Buffer.from(files.get('package.json')!).toString('utf8')) as Manifest;
  const dependencies = Object.entries(manifest.dependencies ?? {});
  const targets = Object.values(manifest.exports ?? {}).flatMap(value => typeof value === 'string' ? [value] : Object.values(value));
  if (manifest.name !== sellerPackageName || manifest.version !== version || manifest.private === true || manifest.type !== 'module'
    || manifest.license !== 'MIT' || manifest.sideEffects !== false
    || manifest.repository?.url !== sellerRepository || manifest.repository.directory !== sellerDirectory
    || JSON.stringify(manifest.bin) !== JSON.stringify({ [sellerCommand]: './dist/check.js' })
    || manifest.scripts || manifest.devDependencies || manifest.peerDependencies || manifest.optionalDependencies
    || dependencies.map(([name]) => name).sort().join() !== sellerDependencies.join()
    || dependencies.some(([, value]) => !/^\d+\.\d+\.\d+$/.test(value))
    || !targets.length || targets.some(target => !target.startsWith('./') || !files.has(target.slice(2)) || (/\.[cm]?ts$/.test(target) && !target.endsWith('.d.ts'))))
    throw new Error('Seller package identity mismatch.');
  for (const [entry, types] of [['.', 'index'], ['./testing', 'testing']] as const) {
    const target = manifest.exports?.[entry];
    if (typeof target !== 'object' || target.types !== `./dist/${types}.d.ts` || target.default !== `./dist/${types}.js`)
      throw new Error(`Seller entry point ${entry} needs JavaScript and its types.`);
  }
  if (!Buffer.from(files.get('dist/check.js')!).toString('utf8').startsWith('#!/usr/bin/env node\n'))
    throw new Error('The seller test command must start with a Node shebang.');
  return { files, digest: archiveDigest(files) };
}
