import type { JSX } from '../src/components';
import preview from '../.storybook/preview';
import { MyComponent } from '../src/components/my-component/my-component';

// CSF Factories: the same component as MyComponent.stories.tsx, written with `definePreview`.
const meta = preview.meta<JSX.MyComponent>({
  title: 'MyComponentFactory',
  component: MyComponent,
  parameters: {
    layout: 'centered',
  },
});

export const Primary = meta.story({
  args: {
    first: 'John',
    last: 'Doe',
    middle: 'Michael',
    booleanTest: false,
  },
});
