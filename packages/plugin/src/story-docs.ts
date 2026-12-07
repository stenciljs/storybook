/**
 * Story snippets for Storybook's `core/story-docs` service (`docs show`,
 * `docs show-story`). Runs in the Storybook main process, see
 * `experimental_storyDocsProvider` in `preset.ts`.
 *
 * A snippet is, in order of preference: the story's authored source
 * (`parameters.docs.source.code`), its `render` function as written, or an
 * element built from the story's literal args, e.g. `<my-component first="Jane">`.
 */
import { resolve } from 'path';
import type { JsonDocsComponent } from '@stencil/core/internal';
import { getComponentIdFromEntry, getStoryImportPathFromEntry } from 'storybook/internal/common';
import { storyNameFromExport } from 'storybook/internal/csf';
import {
  type CsfFile,
  type ReferenceContext,
  type ResolvedStoryArgs,
  authoredSource,
  createStoryArgsResolver,
  resolveObjectMembers,
  createStoryReferenceResolver,
  extractStoryJSDocInfo,
  noSnippetWarning,
  resolveEffectiveRender,
  unresolvedWarning,
} from 'storybook/internal/csf-tools';
import type { StoryDoc, StoryDocsProviderInput } from 'storybook/internal/types';
import { parseStoryFile, readDocsJson, resolveComponent } from './docgen-shared';

// Caches module resolutions across builds; each build opens its own resolver.
const openStoryReferences = createStoryReferenceResolver();

/** Removes the indent the continuation lines share, leaving the first line as is. */
const dedent = (code: string) => {
  const [first, ...rest] = code.split('\n');
  const indent = Math.min(...rest.filter((l) => l.trim()).map((l) => l.match(/^\s*/)![0].length), Infinity);
  return [first, ...rest.map((l) => l.slice(indent === Infinity ? 0 : indent))].join('\n');
};

const escapeAttr = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/**
 * `parameters.slots` as children, the way the renderer places them: `default` as is, any other
 * key in a `slot="key"` element. Reads the story's slots, else the meta's. Slots it cannot read
 * (not a string or JSX) are listed in `skipped`.
 */
const slotChildren = (csf: CsfFile, resolved: ResolvedStoryArgs, ctx: ReferenceContext) => {
  const members = (node: any) => (node?.type === 'ObjectExpression' ? resolveObjectMembers(node, ctx) : undefined);
  const slots = [resolved.storyMembers, resolved.metaMembers]
    .map((m) => members(members(m.properties.parameters)?.properties.slots))
    .find(Boolean);
  const children: string[] = [];
  const skipped: string[] = [];
  for (const [name, node] of Object.entries<any>(slots?.properties ?? {})) {
    // Fragments lose their wrapper, and multi-line JSX loses the indent it had in the story file.
    const inner = (code: string) => dedent(code.replace(/^<>\s*|\s*<\/>$/g, ''));
    const source = node?.type?.startsWith('JSX') ? csf.editor.source(node) : undefined;
    if (node?.type === 'Literal' && typeof node.value === 'string') {
      children.push(name === 'default' ? node.value : `<span slot="${name}">${node.value}</span>`);
    } else if (node?.type === 'JSXFragment' && source) {
      const body = inner(source);
      children.push(name === 'default' ? body : `<span slot="${name}">\n${body.replace(/^/gm, '  ')}\n</span>`);
    } else if (node?.type === 'JSXElement' && source) {
      children.push(
        name === 'default' ? dedent(source) : dedent(source).replace(/^<([\w-]+)/, `<$1 slot="${name}"`),
      );
    } else {
      skipped.push(`slot ${name}`);
    }
  }
  return { children, skipped };
};

/** `<tag attr="value">` from literal args. Anything it cannot print is listed in `skipped`. */
const elementFromArgs = (
  tag: string,
  props: JsonDocsComponent['props'],
  args: Record<string, any>,
  children: string[] = [],
) => {
  const attributes: string[] = [];
  const skipped: string[] = [];
  for (const [name, node] of Object.entries(args)) {
    const attr = props.find((p) => p.name === name)?.attr;
    const value = node?.value;
    const printable = node?.type === 'Literal' && ['string', 'number', 'boolean'].includes(typeof value);
    if (!attr || !printable) {
      skipped.push(name);
    } else if (value === true) {
      attributes.push(attr);
    } else {
      // `false` is printed too: Stencil reads `attr="false"` as false, and a boolean prop
      // that defaults to true needs it.
      attributes.push(`${attr}="${escapeAttr(String(value))}"`);
    }
  }
  const open = `<${tag}${attributes.map((a) => ` ${a}`).join('')}>`;
  const body = children.length ? `\n${children.map((c) => c.replace(/^/gm, '  ')).join('\n')}\n` : '';
  return { snippet: `${open}${body}</${tag}>`, skipped };
};

export const buildStoryDocs =
  ({ docsJsonPath, rootDir }: { docsJsonPath: string; rootDir: string }) =>
  async ({ entry }: StoryDocsProviderInput) => {
    const storyImportPath = getStoryImportPathFromEntry(entry);
    const docs = readDocsJson(docsJsonPath);
    if (!storyImportPath || !docs) return undefined;

    const storyFile = resolve(process.cwd(), storyImportPath);
    const csf = parseStoryFile(storyFile, entry.title);
    const component = csf && resolveComponent(csf, docs, rootDir, storyFile);
    if (!csf || typeof component !== 'object') return undefined; // not a known Stencil component: next provider

    const resolver = createStoryArgsResolver(csf, { filePath: storyFile, ...openStoryReferences() });

    const stories = Object.fromEntries(
      Object.entries(csf._stories).map(([exportName, story]): [string, StoryDoc] => {
        const doc: StoryDoc = { id: story.id, name: story.name ?? storyNameFromExport(exportName) };
        try {
          Object.assign(doc, extractStoryJSDocInfo(csf._storyStatements[exportName], csf.editor));
          const resolved = resolver.resolve(exportName);
          const authored = authoredSource(resolved, resolver.ctx);
          const render = resolveEffectiveRender(csf, exportName, resolver.ctx);

          if (authored.kind === 'code') {
            doc.snippet = authored.code;
          } else if (authored.kind !== 'disabled' && render.kind === 'resolved') {
            doc.snippet = csf.editor.source(render.node);
          } else if (authored.kind !== 'disabled') {
            const slots = slotChildren(csf, resolved, resolver.ctx);
            const { snippet, skipped } = elementFromArgs(component.tag, component.props, resolved.args, slots.children);
            skipped.push(...slots.skipped);
            const unresolved = [
              ...(authored.kind === 'unresolvable' ? [authored.source] : []),
              ...resolved.unresolved,
              ...skipped,
            ];
            doc.snippet = snippet;
            doc.warning = unresolvedWarning(unresolved);
          }
          if (doc.snippet === undefined && !doc.warning && authored.kind !== 'disabled') {
            doc.warning = noSnippetWarning([]);
          }
        } catch (e) {
          doc.error = {
            name: e instanceof Error ? e.name : 'Error',
            message: e instanceof Error ? e.message : String(e),
          };
        }
        return [story.id, doc];
      }),
    );

    return { id: getComponentIdFromEntry(entry), name: component.tag, path: storyImportPath, stories };
  };
