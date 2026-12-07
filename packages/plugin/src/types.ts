import { JSX as StencilJSX, VNode } from '@stencil/core';
import { StorybookConfigVite } from '@storybook/builder-vite';
import type {
  AddonTypes,
  Meta as CsfMeta,
  MetaInput,
  MetaTypes,
  Preview as CsfPreview,
  Story as CsfStory,
  StoryArgs,
  TypedMetaArgKeys,
  WithRenderArgs,
} from 'storybook/internal/csf';
import type {
  AnnotatedStoryFn,
  ArgsStoryFn,
  Args,
  ComponentAnnotations,
  DecoratorFunction,
  StoryContext as GenericStoryContext,
  LoaderFunction,
  ProjectAnnotations,
  StoryAnnotations,
  StorybookConfig as StorybookConfigBase,
  StrictArgs,
  WebRenderer,
} from 'storybook/internal/types';

interface DevJSX {
  fileName: string;
  lineNumber: number;
  columnNumber: number;
  stack?: string;
}

type JSXChildren =
  | string
  | number
  | boolean
  | null
  | undefined
  | Function
  | RegExp
  | JSXChildren[]
  | Promise<JSXChildren>
  | VNode;

type ComponentChildren<PROPS> = PROPS extends {
  children: any;
}
  ? never
  : {
      children?: JSXChildren;
    };
type PublicProps<PROPS> = (PROPS extends Record<any, any>
  ? Omit<PROPS, `${string}$`>
  : unknown extends PROPS
    ? {}
    : PROPS) &
  ComponentChildren<PROPS>;

type FunctionComponent<P = unknown> = {
  renderFn(props: P, key: string | null, flags: number, dev?: DevJSX): VNode;
}['renderFn'];
type Component<PROPS = unknown> = FunctionComponent<PublicProps<PROPS>>;

export interface StencilRenderer<T> extends WebRenderer {
  component: Component<T> | any;
  storyResult: ReturnType<Component<T>>;
  args: T;
}

export type Preview = ProjectAnnotations<StencilRenderer<unknown>>;
/**
 * Metadata to configure the stories for a component.
 *
 * @see [Default export](https://storybook.js.org/docs/formats/component-story-format/#default-export)
 */
export type Meta<TArgs = Args> = ComponentAnnotations<StencilRenderer<TArgs>, TArgs>;

/**
 * Story function that represents a CSFv2 component example.
 *
 * @see [Named Story exports](https://storybook.js.org/docs/formats/component-story-format/#named-story-exports)
 */
export type StoryFn<TArgs = Args> = AnnotatedStoryFn<StencilRenderer<TArgs>, TArgs>;

/**
 * Story function that represents a CSFv3 component example.
 *
 * @see [Named Story exports](https://storybook.js.org/docs/formats/component-story-format/#named-story-exports)
 */
export type StoryObj<TArgs = Args> = StoryAnnotations<StencilRenderer<TArgs>, TArgs>;

export type Decorator<TArgs = StrictArgs> = DecoratorFunction<StencilRenderer<TArgs>, TArgs>;
export type Loader<TArgs = StrictArgs> = LoaderFunction<StencilRenderer<TArgs>, TArgs>;
export type StoryContext<TArgs = StrictArgs> = GenericStoryContext<StencilRenderer<TArgs>, TArgs>;

export interface StencilTypes extends StencilRenderer<Args> {}

/** Stencil's `Preview` for CSF Factories, returned by `definePreview()`. */
export interface StencilPreview<T extends AddonTypes> extends Omit<CsfPreview<StencilTypes & T>, 'meta' | 'type'> {
  /** Adds types to the stories made from this preview, e.g. an arg only some components take. */
  type<S>(): StencilPreview<T & S>;
  /**
   * Meta for a component. Give the component's props as the type argument:
   * `preview.meta<JSX.MyComponent>({ component: MyComponent })`.
   */
  meta<
    TArgs = Args,
    Decorators extends DecoratorFunction<StencilTypes & T, any> = DecoratorFunction<StencilTypes & T, any>,
    TMetaArgKeys extends PropertyKey = never,
  >(
    meta: { render?: ArgsStoryFn<StencilTypes & T, TArgs & T['args']> } & MetaInput<StencilTypes & T, TArgs, Decorators, TMetaArgKeys>,
  ): StencilMeta<MetaTypes<StencilTypes & T, TArgs, Decorators, TMetaArgKeys>, TMetaArgKeys>;
}

/** Returned by `preview.meta()`; `meta.story()` makes a story. */
export interface StencilMeta<T extends StencilTypes, TMetaArgKeys extends PropertyKey = never>
  extends CsfMeta<T, TMetaArgKeys> {
  story<TInput extends StoryAnnotations<T, T['args'], StoryArgs<T['args'], TMetaArgKeys>>>(
    story: TInput,
  ): StencilStory<T, TInput>;
  /** Only when meta provides every required arg. */
  story(..._args: Partial<T['args']> extends StoryArgs<T['args'], TMetaArgKeys> ? [] : [never]): StencilStory<T, {}>;
  type<S>(): StencilMeta<T & S, TypedMetaArgKeys<TMetaArgKeys, S>>;
}

export interface StencilStory<T extends StencilTypes, TInput extends StoryAnnotations<T, T['args']>>
  extends CsfStory<T, TInput> {}

export type StorybookConfig = Omit<StorybookConfigBase, 'framework'> & {
  framework:
    | '@stencil/storybook-plugin'
    | {
        name: '@stencil/storybook-plugin';
        options?: {
          /**
           * Path to Stencil's `docs-json` output, relative to the project root. Used to
           * give AI agents component docs (`npx storybook skills component-docs`).
           *
           * @default 'dist/custom-elements.json'
           */
          docsJson?: string;
        };
      };
} & StorybookConfigVite;

/**
 * Extend the JSX namespace to include StencilJSX.IntrinsicElements, StencilJSX.Element, and StencilJSX.ElementClass.
 * This is necessary to allow the use of Stencil components in Storybook.
 * Without we get are getting type errors.
 */
type StencilIntrinsic = StencilJSX.IntrinsicElements;
type StencilElement = StencilJSX.Element;

declare global {
  namespace JSX {
    interface IntrinsicElements extends StencilIntrinsic {}
    interface Element extends StencilElement {}
    interface ElementClass {}
  }
}
