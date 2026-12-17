/**
 * Storybook 11.0.8 changed the docgen and story docs provider API: providers
 * are called with a list of inputs and answer with one `PromiseSettledResult`
 * per input, in the same order. Earlier versions call with one input and want
 * its payload. These helpers accept both shapes at runtime, so the plugin
 * works across the whole `storybook` peer range without version checks.
 *
 * They return `any` so the same code type-checks against both the old and the
 * new Storybook types.
 *
 * See https://github.com/stenciljs/storybook/issues/63
 */

const isList = <T>(value: T | readonly T[]): value is readonly T[] => Array.isArray(value);

/** For a function that Storybook calls with one input, or from 11.0.8 with a list. */
export const forOneOrList =
  <TInput, TOutput>(one: (input: TInput) => Promise<TOutput>): any =>
  (inputs: TInput | readonly TInput[]) =>
    isList(inputs) ? Promise.allSettled(inputs.map((input) => one(input))) : one(inputs);

/** For a middleware over one input, such as a docgen provider. */
export const middlewareForOneOrList =
  <TInput, TOutput>(
    middleware: (next: (input: TInput) => Promise<TOutput>) => (input: TInput) => Promise<TOutput>,
  ): any =>
  (next: any) =>
  (inputs: TInput | readonly TInput[]) => {
    if (!isList(inputs)) {
      return middleware(next)(inputs);
    }
    const one = middleware(async (input) => {
      const [result] = await next([input]);
      if (result.status === 'rejected') throw result.reason;
      return result.value;
    });
    return Promise.allSettled(inputs.map((input) => one(input)));
  };
