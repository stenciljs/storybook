import { definePreview, setCustomElementsManifest } from '@stencil/storybook-plugin';
import customElements from '../dist/custom-elements.json';
import { defineCustomElements } from '../loader';

defineCustomElements();
setCustomElementsManifest(customElements);

export default definePreview({
  addons: [],
  parameters: {
    actions: { argTypesRegex: '^on[A-Z].*' },
    docs: {
      source: {
        excludeDecorators: true,
      },
    },
  },
  tags: ['autodocs'],
});
