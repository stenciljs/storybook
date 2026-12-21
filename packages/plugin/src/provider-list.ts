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

/**
 * For a middleware over one input, such as a docgen provider.
 *
 * With a list, the inputs the middleware hands to `next` are sent on in one
 * list rather than one call each, so the next provider keeps its batching.
 * A batch goes out once no input is still running middleware code: each one
 * has either settled or is waiting on `next`.
 */
export const middlewareForOneOrList =
  <TInput, TOutput>(
    middleware: (next: (input: TInput) => Promise<TOutput>) => (input: TInput) => Promise<TOutput>,
  ): any =>
  (next: any) =>
  (inputs: TInput | readonly TInput[]) => {
    if (!isList(inputs)) {
      return middleware(next)(inputs);
    }

    type Waiting = { input: TInput; resolve: (value: TOutput) => void; reject: (reason: unknown) => void };
    let queue: Waiting[] = [];
    // Inputs running middleware code now, so they may still call `next`.
    let busy = inputs.length;

    const flush = () => {
      if (busy > 0 || queue.length === 0) return;
      const batch = queue;
      queue = [];
      Promise.resolve()
        .then(() => next(batch.map((waiting) => waiting.input)))
        .then(
          (results: readonly PromiseSettledResult<TOutput>[] | undefined) =>
            batch.forEach((waiting, i) => {
              const result = results?.[i];
              if (!result) {
                waiting.reject(
                  new Error(
                    `The next provider answered ${batch.length} input(s) with ${results?.length ?? 0} result(s); input ${i} has none.`,
                  ),
                );
              } else if (result.status === 'rejected') {
                waiting.reject(result.reason);
              } else {
                waiting.resolve(result.value);
              }
            }),
          (error: unknown) => batch.forEach((waiting) => waiting.reject(error)),
        );
    };

    const one = middleware(
      (input) =>
        new Promise<TOutput>((resolve, reject) => {
          queue.push({
            input,
            resolve: (value) => {
              busy++;
              resolve(value);
            },
            reject: (reason) => {
              busy++;
              reject(reason);
            },
          });
          busy--;
          flush();
        }),
    );

    return Promise.allSettled(
      inputs.map((input) =>
        Promise.resolve()
          .then(() => one(input))
          .finally(() => {
            busy--;
            flush();
          }),
      ),
    );
  };
