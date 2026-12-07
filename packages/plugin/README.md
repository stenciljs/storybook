# StencilJS Storybook Plugin

> This is still early and work in progress, don't use it yet!

## Setup

In an existing StencilJS project, run:

```sh
npx storybook@next init
```

to setup a new Storybook project. Select any preset available, e.g. Lit and finish the setup process. After, install the StencilJS preset.

```sh
npm i --save-dev @stencil/storybook-plugin
```

Last, update the `.storybook/main.ts` file as following:

```ts
const config = {
  stories: ["../src/**/*.stories.@(js|jsx|ts|tsx)"],
  addons: [
    "@storybook/addon-links",
    "@storybook/addon-essentials",
    "@storybook/addon-interactions",
  ],
  framework: {
    name: "@stencil/storybook-plugin"
  }
};

export default config;
```

See the [Storybook Docs](https://storybook.js.org/docs/7.0/qwik/get-started/introduction) for the best documentation on getting started with Storybook.

## Autodocs

The plugin can automatically generate documentation and argTypes from your Stencil component metadata. In your `.storybook/preview.ts`, import and call `setCustomElementsManifest`:

```tsx
import { setCustomElementsManifest } from '@stencil/storybook-plugin';
import customElements from '../dist/custom-elements.json';

setCustomElementsManifest(customElements);
```

This will automatically populate:
- Component props documentation
- ArgTypes with proper controls
- Events documentation
- Slots documentation
- CSS custom properties

## Component docs for AI agents

Storybook 11 ships a `component-docs` skill (`npx storybook skills component-docs`) that lets an AI agent look up your components' props, events and slots. The plugin feeds it from Stencil's `docs-json` output, so add that output target to `stencil.config.ts`:

```ts
outputTargets: [{ type: 'docs-json', file: 'dist/custom-elements.json' }],
```

The plugin looks for `dist/custom-elements.json` by default. If you write it elsewhere, point to it (relative to the project root) in `.storybook/main.ts`:

```ts
framework: { name: '@stencil/storybook-plugin', options: { docsJson: 'dist/docs.json' } },
```

Each story also gets a code snippet: its `parameters.docs.source.code` or `render` function as written, or otherwise an element built from the story's literal args (`<my-component first="Jane"></my-component>`). Args the plugin cannot print this way are listed in a warning.

These snippets are for AI agents (`docs show`) and are static. `parameters.slots` are printed as children (`default` as is, any other key in a `slot="key"` element), when they are strings or JSX. A story with a `render` function returns the function as written, with `{...args}` unfilled. The Code panel in the Storybook UI is separate and keeps following the controls and slots.

Rebuild Stencil to refresh the docs. Without the file, the skill reports that there are no component docs.

## CSF Factories

Use `definePreview` in `.storybook/preview.ts` and write stories with `preview.meta()` and `meta.story()`:

```ts
// .storybook/preview.ts
import { definePreview } from '@stencil/storybook-plugin';

export default definePreview({ addons: [], parameters: { layout: 'centered' } });
```

```tsx
// my-component.stories.tsx
import preview from '../.storybook/preview';
import type { JSX } from './components';

const meta = preview.meta<JSX.MyComponent>({ component: 'my-component' });

export const Primary = meta.story({ args: { first: 'John' } });
```

Give the component's props as the type argument of `meta()`.

Stories import the preview file, and the preview imports `dist/custom-elements.json`. A story under Stencil's `src` is compiled by Stencil, which would then need that file before it has written it. Keep factory stories outside `src` (the examples use a `stories` folder and add it to `stories` in `main.ts`).

## Usage

A basic story will look like this:

```tsx
import type { Meta, StoryObj } from '@stencil/storybook-plugin';
import { h } from '@stencil/core';

import { MyComponent } from './my-component';

const meta = {
  title: 'MyComponent',
  component: MyComponent,
  parameters: {
    layout: 'centered',
  },
  argTypes: {
    first: { control: 'text' },
    last: { control: 'text' },
    middle: { control: 'text' },
  },
  args: { first: 'John', last: 'Doe', middle: 'Michael' },
} satisfies Meta<MyComponent>;

export default meta;
type Story = StoryObj<MyComponent>;

export const Primary: Story = {
  args: {
    first: 'John',
    last: 'Doe',
    middle: 'Michael',
  },
  render: (props) => {
    return <my-component {...props} />;
  }
};
```

If you are using slots in your component, pass them as parameters to the story object like this:

```tsx
import type { Meta, StoryObj } from '@stencil/storybook-plugin';
import { h } from '@stencil/core';

import { MySlotted } from './my-slotted';

const meta = {
  title: 'MySlotted',
  component: MySlotted,
  parameters: {
    layout: 'centered',
  },
} satisfies Meta<MySlotted>;

export default meta;
type Story = StoryObj<MySlotted>;

export const Primary: Story = {
  args: {},
  parameters: {
    slots: {
      default: 'Hello World',
      another: <div>another</div>
    },
  }
};
```

## Source Code Display

The plugin supports displaying source code in multiple formats:

### Language Options

Set the source language in your story parameters:

```tsx
export default {
  parameters: {
    docs: {
      source: {
        language: 'html', // or 'jsx', 'tsx'
      },
    },
  },
} satisfies Meta<MyComponent>;
```

**HTML format:**
```html
<my-component class="example" first="John"></my-component>
```

**JSX/TSX format:**
```jsx
<MyComponent className="example" first="John" />
```

When using `jsx` or `tsx`:
- Custom elements (with hyphens) are converted to PascalCase: `<my-component>` → `<MyComponent>`
- Standard HTML elements remain lowercase: `<div>`, `<span>`
- HTML attributes are converted to JSX equivalents: `class` → `className`, `for` → `htmlFor`, `tabindex` → `tabIndex`
- Long attribute lists automatically wrap to multiple lines (80 character threshold)

### Global Source Format Control

You can add a toolbar control to switch between formats globally:

```tsx
// .storybook/preview.tsx
export const globalTypes = {
  source: {
    name: 'Source Format',
    defaultValue: 'html',
    description: 'Select the source format',
    toolbar: {
      items: ['html', 'jsx', 'tsx'],
      icon: 'markup',
      showName: true,
      dynamicTitle: true,
    },
  },
};

export const decorators = [
  (story, context) => {
    const sourceLanguage = context.globals.source || 'html';
    context.parameters.docs = context.parameters.docs || {};
    context.parameters.docs.source = context.parameters.docs.source || {};
    context.parameters.docs.source.language = sourceLanguage;
    return story();
  },
];
```

This adds a "Source Format" dropdown to the Storybook toolbar, allowing you to switch between HTML and JSX/TSX display on the fly.

### Troubleshooting

If you encounter any issues with the story rendering, please check the following:

- If your `customElementsExportBehavior` is set to a value that lazy loads components, ensure that you are using `defineCustomElements()` in `preview.ts`. You should also define your component as a string in your story file: `component: 'my-component'` as it does not yet exist in the custom element registry.
- If your `customElementsExportBehavior` is set to a value like `auto-define-custom-elements` or `default`, do not include `defineCustomElements()` in `preview.ts` and use the constructor as the component value in your story file: `component: MyComponent`.
- Check the console for any error messages.

## Limitations

This is early development and we are still seeing some limitations we want to see fixed:

- Story is completely reloaded when component is changed (no hot module replacement)
- There is no automation yet for easily scaffolding storybook in a Stencil project.
- Stories are run in dev mode - no SSR, or serialization happens

Please get involved and support the project with code contributions. Thanks!
