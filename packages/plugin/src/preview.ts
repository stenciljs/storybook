import { definePreview as definePreviewBase, type InferTypes, type PreviewAddonEntry } from 'storybook/internal/csf';
import type { ProjectAnnotations } from 'storybook/internal/types';

import * as entryPreview from './entry-preview';
import * as entryPreviewDocs from './entry-preview-docs';
import type { StencilPreview, StencilTypes } from './types';

/**
 * Creates the Stencil preview for CSF Factories.
 *
 * @example
 *
 * ```ts
 * // .storybook/preview.ts
 * import { definePreview } from '@stencil/storybook-plugin';
 *
 * export default definePreview({ addons: [], parameters: { layout: 'centered' } });
 * ```
 */
export function definePreview<Addons extends PreviewAddonEntry[]>(
  input: { addons: Addons } & ProjectAnnotations<StencilTypes & InferTypes<Addons>>,
): StencilPreview<StencilTypes & InferTypes<Addons>> {
  return definePreviewBase({
    ...input,
    addons: [entryPreview, entryPreviewDocs, ...(input.addons ?? [])],
  } as any) as any;
}
