// `storybook skills component-docs` is only useful when `docs show` returns the
// component's props, which needs the plugin's docgen provider (docs-json based).
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

for (const pkg of ['example', 'example-lazy']) {
  const run = (...args) =>
    execFileSync('npx', ['storybook', ...args], { cwd: new URL(`../packages/${pkg}/`, import.meta.url), encoding: 'utf8' });

  assert.doesNotMatch(run('skills', 'component-docs'), /no component docs/, `${pkg}: skill is disabled`);
  const show = run('tools', 'docs', 'show', '--id', 'mycomponent');
  assert.match(show, /booleanTest\?: boolean/, `${pkg}: props missing`);
  assert.match(run('tools', 'docs', 'show', '--id', 'mycomponentfactory'), /boolean-test="false"/, `${pkg}: false arg dropped from snippet`);
  assert.match(show, /<my-component first="John" last="Doe" middle="Michael"><\/my-component>/, `${pkg}: story snippet missing`);
  // slots from `parameters.slots`: default as children, others in a `slot` element
  const slotted = run('tools', 'docs', 'show', '--id', 'myslotted');
  assert.match(slotted, /<my-slotted>\s+default\s+<span slot="another">another<\/span>\s+<\/my-slotted>/, `${pkg}: string slots missing`);
  assert.match(slotted, /<div slot="another">another<\/div>/, `${pkg}: element slots missing`);
  assert.match(slotted, /<span slot="another">\s+<h1>hello<\/h1>\s+<h2>world<\/h2>\s+<\/span>/, `${pkg}: fragment slots missing`);
}
console.log('component-docs skill ok');
