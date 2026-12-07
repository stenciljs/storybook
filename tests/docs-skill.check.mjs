// `storybook skills component-docs` is only useful when `docs show` returns the
// component's props, which needs the plugin's docgen provider (docs-json based).
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

for (const pkg of ['example', 'example-lazy']) {
  const run = (...args) =>
    execFileSync('npx', ['storybook', ...args], { cwd: new URL(`../packages/${pkg}/`, import.meta.url), encoding: 'utf8' });

  assert.doesNotMatch(run('skills', 'component-docs'), /no component docs/, `${pkg}: skill is disabled`);
  assert.match(run('tools', 'docs', 'show', '--id', 'mycomponent'), /booleanTest\?: boolean/, `${pkg}: props missing`);
}
console.log('component-docs skill ok');
