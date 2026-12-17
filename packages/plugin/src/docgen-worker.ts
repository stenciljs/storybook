/**
 * Docgen provider for Storybook's `core/docgen` service. It runs in a worker
 * thread owned by Storybook core (see `experimental_docgenProvider` in
 * `preset.ts`), so keep it free of browser-only imports.
 *
 * It maps a story file to a Stencil component and answers with the component's
 * entry in the `docs-json` output target.
 */
import { relative, resolve } from 'path';
import type { JsonDocsComponent } from '@stencil/core/internal';
import { getComponentIdFromEntry, getStoryImportPathFromEntry } from 'storybook/internal/common';
import type { DocgenMiddleware, DocgenPayload, DocgenProviderInput } from 'storybook/internal/types';
import { extractArgTypesFromElements } from './docs/custom-elements';
import { parseStoryFile, readDocsJson, resolveComponent } from './docgen-shared';
import { middlewareForOneOrList } from './provider-list';

export interface DocgenWorkerOptions {
  /** Absolute path to the Stencil `docs-json` output. */
  docsJsonPath: string;
  /** Stencil project root: the `filePath` of each component is relative to it. */
  rootDir: string;
}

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

type ExtractDocgen = (input: DocgenProviderInput) => Promise<DocgenPayload | undefined>;

/**
 * Works per input. Storybook 11.0.8+ calls with a list; `middlewareForOneOrList`
 * fans it out, so this body stays the same for both API shapes.
 */
export const createDocgenProvider = ({ docsJsonPath, rootDir }: DocgenWorkerOptions): DocgenMiddleware =>
  middlewareForOneOrList((next: ExtractDocgen): ExtractDocgen => async (input) => {
    const storyPath = getStoryImportPathFromEntry(input.entry);
    const docs = readDocsJson(docsJsonPath);
    if (!storyPath || !docs) return next(input);

    const id = getComponentIdFromEntry(input.entry);
    const csf = parseStoryFile(resolve(process.cwd(), storyPath), input.entry.title);
    const component = csf && resolveComponent(csf, docs, rootDir, resolve(process.cwd(), storyPath));
    if (!component) return next(input);

    if (typeof component === 'string') {
      return {
        id,
        name: component,
        path: storyPath,
        jsDocTags: {},
        error: {
          name: 'component-not-found',
          message: `\`${component}\` is not in ${relative(process.cwd(), docsJsonPath)}. Rebuild Stencil so the \`docs-json\` output is current.`,
        },
      } satisfies DocgenPayload;
    }

    const found = component;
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
  });
