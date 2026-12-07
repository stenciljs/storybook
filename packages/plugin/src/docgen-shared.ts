import { readFileSync, statSync } from 'fs';
import { resolve } from 'path';
import type { JsonDocs, JsonDocsComponent } from '@stencil/core/internal';
import { createMetaComponentResolver } from 'storybook/internal/common';
import { type CsfFile, loadCsf } from 'storybook/internal/csf-tools';

const stripExt = (file: string) => file.replace(/\.[cm]?[jt]sx?$/, '');

// Re-read only when Stencil rewrites the file (every component rebuild in dev).
let cache: { path: string; mtimeMs: number; docs: JsonDocs } | undefined;
export const readDocsJson = (path: string): JsonDocs | undefined => {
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

/** A story file as Storybook's indexer reads it, or `undefined` when it cannot be read or parsed. */
export const parseStoryFile = (storyFile: string, title: string): CsfFile | undefined => {
  try {
    return loadCsf(readFileSync(storyFile, 'utf8'), { makeTitle: () => title, fileName: storyFile }).parse();
  } catch {
    return undefined;
  }
};

/**
 * The Stencil component a story file documents, or its tag name when it is not
 * in the docs (`undefined` when `meta.component` is not set).
 */
export const resolveComponent = (csf: CsfFile, docs: JsonDocs, rootDir: string, storyFile: string): JsonDocsComponent | string | undefined => {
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
  const tag = typeof node?.value === 'string' ? node.value : undefined;
  return tag && (docs.components.find((c) => c.tag.toLowerCase() === tag.toLowerCase()) ?? tag);
};
