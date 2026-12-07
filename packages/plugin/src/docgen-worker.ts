/**
 * Docgen provider for Storybook's `core/docgen` service. It runs in a worker
 * thread owned by Storybook core (see `experimental_docgenProvider` in
 * `preset.ts`), so keep it free of browser-only imports.
 *
 * It maps a story file to a Stencil component and answers with the component's
 * entry in the `docs-json` output target.
 */
import { readFileSync, statSync } from 'fs';
import { relative, resolve } from 'path';
import type { JsonDocs, JsonDocsComponent } from '@stencil/core/internal';
import { createMetaComponentResolver, getComponentIdFromEntry, getStoryImportPathFromEntry } from 'storybook/internal/common';
import { loadCsf } from 'storybook/internal/csf-tools';
import type { DocgenMiddleware, DocgenPayload } from 'storybook/internal/types';
import { extractArgTypesFromElements } from './docs/custom-elements';

export interface DocgenWorkerOptions {
  /** Absolute path to the Stencil `docs-json` output. */
  docsJsonPath: string;
  /** Stencil project root: the `filePath` of each component is relative to it. */
  rootDir: string;
}

const stripExt = (file: string) => file.replace(/\.[cm]?[jt]sx?$/, '');

// Re-read only when Stencil rewrites the file (every component rebuild in dev).
let cache: { path: string; mtimeMs: number; docs: JsonDocs } | undefined;
const readDocsJson = (path: string): JsonDocs | undefined => {
  try {
    const { mtimeMs } = statSync(path);
    if (cache?.path !== path || cache.mtimeMs !== mtimeMs) {
      cache = { path, mtimeMs, docs: JSON.parse(readFileSync(path, 'utf8')) };
    }
    return cache.docs;
  } catch {
    return undefined;
  }
};

const resolveComponent = (docs: JsonDocs, rootDir: string, storyFile: string, title: string): JsonDocsComponent | string | undefined => {
  const csf = loadCsf(readFileSync(storyFile, 'utf8'), { makeTitle: () => title, fileName: storyFile }).parse();

  // `component: MyComponent` (constructor): follow the import to the declaring
  // file and match it to the component's `filePath`.
  const resolved = createMetaComponentResolver()(csf, storyFile);
  if ('component' in resolved && resolved.component.path) {
    const declaring = stripExt(resolved.component.path);
    const found = docs.components.find((c) => stripExt(resolve(rootDir, c.filePath)) === declaring);
    if (found) return found;
  }

  // `component: 'my-component'` (tag name, e.g. lazy builds).
  const node = (csf as any)._metaNode?.properties?.find((p: any) => p.key?.name === 'component')?.value;
  return typeof node?.value === 'string' ? node.value : undefined;
};

const jsDocTags = (component: JsonDocsComponent) =>
  component.docsTags.reduce<Record<string, string[]>>((tags, { name, text }) => {
    (tags[name] ||= []).push(text ?? '');
    return tags;
  }, {});

/**
 * Core's docs tools only read props from React docgen; any other framework
 * hands over Markdown through `apiDescription`, which replaces the props section.
 */
const list = (heading: string, items: { name: string; docs: string; detail?: string }[]) =>
  items.length
    ? [`## ${heading}`, '', ...items.map((i) => `- \`${i.name}\`${i.detail ? ` (${i.detail})` : ''}${i.docs ? `: ${i.docs}` : ''}`), '']
    : [];

const buildApiDescription = (c: JsonDocsComponent) =>
  [
    ...(c.props.length
      ? [
          '## Props',
          '',
          '```ts',
          'type Props = {',
          ...c.props.flatMap((p) => [
            ...(p.docs ? [`  /** ${p.docs.replace(/\s*\n\s*/g, ' ')} */`] : []),
            `  ${p.name}${p.required ? '' : '?'}: ${p.complexType?.original ?? p.type}${p.default !== undefined ? ` = ${p.default}` : ''};${p.attr ? ` // attribute: ${p.attr}` : ''}`,
          ]),
          '};',
          '```',
          '',
        ]
      : []),
    ...list('Events', c.events.map((e) => ({ name: e.event, docs: e.docs, detail: `detail: ${e.detail}` }))),
    ...list('Methods', c.methods.map((m) => ({ name: m.name, docs: m.docs, detail: m.signature }))),
    ...list('Slots', c.slots.map((sl) => ({ name: sl.name || 'default', docs: sl.docs }))),
    ...list('CSS parts', c.parts),
    ...list('CSS custom properties', c.styles.map((st) => ({ name: st.name, docs: st.docs }))),
  ]
    .join('\n')
    .trim();

export const createDocgenProvider =
  ({ docsJsonPath, rootDir }: DocgenWorkerOptions): DocgenMiddleware =>
  (next) =>
  async (input) => {
    const storyPath = getStoryImportPathFromEntry(input.entry);
    const docs = readDocsJson(docsJsonPath);
    if (!storyPath || !docs) return next(input);

    const id = getComponentIdFromEntry(input.entry);
    let component: ReturnType<typeof resolveComponent>;
    try {
      component = resolveComponent(docs, rootDir, resolve(process.cwd(), storyPath), input.entry.title);
    } catch {
      return next(input);
    }
    if (!component) return next(input);

    const found =
      typeof component === 'string'
        ? docs.components.find((c) => c.tag.toLowerCase() === component.toLowerCase())
        : component;
    if (!found) {
      return {
        id,
        name: component as string,
        path: storyPath,
        jsDocTags: {},
        error: {
          name: 'component-not-found',
          message: `\`${component}\` is not in ${relative(process.cwd(), docsJsonPath)}. Rebuild Stencil so the \`docs-json\` output is current.`,
        },
      } satisfies DocgenPayload;
    }

    return {
      id,
      name: found.tag,
      path: storyPath,
      description: found.docs || undefined,
      jsDocTags: jsDocTags(found),
      apiDescription: buildApiDescription(found),
      // every entry mapped by extractArgTypesFromElements sets `name`
      argTypes: (extractArgTypesFromElements(found.tag, docs) ?? undefined) as DocgenPayload['argTypes'],
    } satisfies DocgenPayload;
  };
