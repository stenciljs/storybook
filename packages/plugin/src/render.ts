import { h, VNode } from '@stencil/core';
import { ArgsStoryFn, RenderContext } from 'storybook/internal/types';
import { simulateDOMContentLoaded, simulatePageLoad } from 'storybook/preview-api';

import type { StencilRenderer } from './types';
import { createVdomRoot, type VdomRoot } from './vdom-root';

export const render: ArgsStoryFn<StencilRenderer<unknown>> = (args, context) => {
  const { component, parameters } = context;

  if (Array.isArray(component)) {
    throw new Error('If your story does not contain a render function, you must provide a component property!');
  }
  if (typeof component === 'string' && !customElements.get(component)) {
    throw new Error(
      `Stencil component not found. If you are not lazy loading your components with \`defineCustomElements()\` in preview.ts, pass a constructor value for component in your story \`component: MyComponent\``,
    );
  } else if (typeof component !== 'string' && !customElements.getName(component)) {
    // After HMR the module re-evaluates and produces a new class reference, so
    // getName returns null even though the tag is still registered under component.is.
    if (!(component as any).is || !customElements.get((component as any).is)) {
      throw new Error(
        `Stencil component not found. If you are lazy loading your components with \`defineCustomElements()\` in preview.ts, pass a string value for component in your story \`component: 'my-component'\``,
      );
    }
  }
  const cmpName =
    typeof component === 'string' ? component : (customElements.getName(component) ?? (component as any).is);

  const children: any[] = Object.entries<VNode>(parameters.slots || []).map(([key, value]) => {
    // if the parameter key is 'default' don't give it a slot name so it renders just as a child
    const slot = key === 'default' ? undefined : key;
    // if the value it s a string, create a vnode with the string as the children
    const child =
      typeof value === 'string'
        ? h(undefined, { slot }, value)
        : {
            ...value,
            $attrs$: {
              ...value.$attrs$,
              slot,
            },
          };
    // if the value is a fragment and it is a named slot, create a span element with the slot name
    child.$tag$ = child.$tag$ || (slot ? 'span' : null);
    return child.$tag$ ? child : child.$children$;
  });

  const Component = `${cmpName}`;
  return h(Component, { ...args }, children);
};

/**
 * What is currently rendered into a canvas. Keyed by canvas element, so docs
 * pages with several stories keep one entry per story.
 */
type CanvasState = { kind: 'vdom'; root: VdomRoot } | { kind: 'string'; html: string } | { kind: 'node'; node: Node };

const canvases = new WeakMap<HTMLElement, CanvasState>();

/**
 * Args of the last vnode render per canvas. Patching sets a cleared prop to
 * `undefined`; only a remount gives it its `@Prop()` default back.
 */
const lastArgs = new WeakMap<HTMLElement, Record<string, unknown>>();

/**
 * Renders a story into its canvas.
 *
 * Args changes arrive with `forceRemount: false`; for vnode output we then
 * patch the existing tree so the component keeps its identity, internal state
 * and focus, and its load lifecycle doesn't run again. The tree is rebuilt only
 * when Storybook asks for it (`forceRemount`: story change, the Remount button),
 * when the kind of story output changes, or when an arg that had a value is
 * cleared (so the prop falls back to its default instead of `undefined`).
 *
 * Resolves once every Stencil component in the story reports
 * `componentOnReady()`, so play functions and anything waiting on the render
 * see a fully loaded component.
 */
export async function renderToCanvas(
  { storyFn, showMain, showError, forceRemount, storyContext, name, title }: RenderContext<StencilRenderer<unknown>>,
  canvasElement: StencilRenderer<unknown>['canvasElement'],
) {
  /**
   * If the component is not automatically registered after import, register it here.
   * This must happen before `storyFn()`, because the default `render` throws for unregistered components.
   */
  if (storyContext.component && storyContext.component.is && !customElements.get(storyContext.component.is)) {
    customElements.define(storyContext.component.is, storyContext.component);
  }

  const result = storyFn() as unknown;
  showMain();

  const teardown = () => clearCanvas(canvasElement);
  const previous = canvases.get(canvasElement);

  if (result === null || result === undefined) {
    showError({
      title: `Expecting a Stencil vnode, an HTML string or a DOM node from the story: "${name}" of "${title}".`,
      description:
        'Did you forget to return the JSX from the story? Use "() => <my-component />" when defining the story.',
    });
    return teardown;
  }

  if (typeof result === 'string') {
    if (!forceRemount && previous?.kind === 'string' && previous.html === result) {
      return teardown;
    }
    clearCanvas(canvasElement);
    canvasElement.innerHTML = result;
    canvases.set(canvasElement, { kind: 'string', html: result });
    simulatePageLoad(canvasElement);
    await whenComponentsReady(canvasElement);
    return teardown;
  }

  if (result instanceof Node) {
    if (!forceRemount && previous?.kind === 'node' && previous.node === result && result.parentNode === canvasElement) {
      return teardown;
    }
    clearCanvas(canvasElement);
    canvasElement.appendChild(result);
    canvases.set(canvasElement, { kind: 'node', node: result });
    simulateDOMContentLoaded();
    await whenComponentsReady(canvasElement);
    return teardown;
  }

  // Stencil vnode (or an array of them, e.g. from a fragment).
  let state = previous;
  // Storybook deletes the key when an arg is reset; a control can also set it
  // to `undefined`. Either way the prop should get its default back.
  const args = (storyContext.args ?? {}) as Record<string, unknown>;
  const argCleared = Object.entries(lastArgs.get(canvasElement) ?? {}).some(
    ([key, value]) => value !== undefined && args[key] === undefined,
  );
  const reuse =
    !forceRemount && !argCleared && state?.kind === 'vdom' && state.root.container.parentNode === canvasElement;
  if (!reuse || state?.kind !== 'vdom') {
    clearCanvas(canvasElement);
    const container = document.createElement('div');
    canvasElement.appendChild(container);
    state = { kind: 'vdom', root: createVdomRoot(container) };
    canvases.set(canvasElement, state);
  }
  lastArgs.set(canvasElement, { ...args });

  state.root.patch(result);
  if (!reuse) {
    simulatePageLoad(state.root.container);
  }
  await whenComponentsReady(state.root.container);
  return teardown;
}

function clearCanvas(canvasElement: HTMLElement) {
  const state = canvases.get(canvasElement);
  if (state?.kind === 'vdom') {
    state.root.unmount();
  }
  canvases.delete(canvasElement);
  lastArgs.delete(canvasElement);
  canvasElement.replaceChildren();
}

/** How long a render waits for `componentOnReady()` before going on without it. */
export const COMPONENT_READY_TIMEOUT_MS = 5000;

/**
 * Waits for every Stencil component under `root` to finish loading. Elements
 * that aren't Stencil components (or aren't upgraded yet) have no
 * `componentOnReady` and are skipped.
 *
 * `componentOnReady()` can stay pending forever, e.g. when a lazy component's
 * chunk fails to load or `componentWillLoad` returns a promise that never
 * settles. The wait is capped so such a story still renders, and its play
 * function still runs, instead of hanging.
 */
async function whenComponentsReady(root: Element) {
  const notReady = new Set<Element>();
  const pending: Promise<unknown>[] = [];
  root.querySelectorAll('*').forEach((el) => {
    const ready = (el as { componentOnReady?: () => Promise<unknown> }).componentOnReady;
    if (typeof ready === 'function') {
      notReady.add(el);
      pending.push(Promise.resolve(ready.call(el)).finally(() => notReady.delete(el)));
    }
  });
  if (pending.length === 0) {
    return;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, COMPONENT_READY_TIMEOUT_MS);
  });
  try {
    await Promise.race([Promise.allSettled(pending), timeout]);
  } finally {
    clearTimeout(timer);
  }

  if (notReady.size > 0) {
    const tags = [...new Set([...notReady].map((el) => `<${el.localName}>`))].join(', ');
    console.warn(
      `[@stencil/storybook-plugin] ${tags} did not become ready within ${COMPONENT_READY_TIMEOUT_MS / 1000}s ` +
        '(componentOnReady() never settled). Rendering the story without waiting for it. ' +
        'Check for a component chunk that failed to load or a componentWillLoad() promise that never settles.',
    );
  }
}
