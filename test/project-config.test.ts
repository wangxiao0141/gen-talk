import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

interface PackageManifest {
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  packageManager?: string;
}

async function manifest(): Promise<PackageManifest> {
  const raw = await readFile(new URL('../package.json', import.meta.url), 'utf8');
  return JSON.parse(raw) as PackageManifest;
}

describe('project quality contract', () => {
  it('keeps development and production bound to the loopback interface', async () => {
    const packageJson = await manifest();

    expect(packageJson.scripts?.dev).toContain('127.0.0.1');
    expect(packageJson.scripts?.start).toContain('127.0.0.1');
  });

  it('uses the Oxc toolchain without ESLint or Prettier dependencies', async () => {
    const packageJson = await manifest();
    const dependencies = { ...packageJson.dependencies, ...packageJson.devDependencies };

    expect(packageJson.scripts?.lint).toBe('oxlint .');
    expect(packageJson.scripts?.['format:check']).toBe('oxfmt --check .');
    expect(dependencies).toHaveProperty('oxlint');
    expect(dependencies).toHaveProperty('oxfmt');
    expect(Object.keys(dependencies)).not.toContain('eslint');
    expect(Object.keys(dependencies)).not.toContain('prettier');
  });

  it('pins pnpm and exposes one complete quality gate', async () => {
    const packageJson = await manifest();

    expect(packageJson.packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+$/);
    expect(packageJson.scripts?.check).toContain('format:check');
    expect(packageJson.scripts?.check).toContain('lint');
    expect(packageJson.scripts?.check).toContain('typecheck');
    expect(packageJson.scripts?.check).toContain('test');
    expect(packageJson.scripts?.check).toContain('build');
  });
});
