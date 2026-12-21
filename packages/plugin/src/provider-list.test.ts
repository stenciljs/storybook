import { describe, expect, it, vi } from 'vitest';
import { forOneOrList, middlewareForOneOrList } from './provider-list';

describe('forOneOrList', () => {
  const double = forOneOrList(async (n: number) => {
    if (n < 0) throw new Error(`negative: ${n}`);
    return n * 2;
  });

  it('answers one input with its payload (Storybook < 11.0.8)', async () => {
    await expect(double(2)).resolves.toBe(4);
    await expect(double(-1)).rejects.toThrow('negative: -1');
  });

  it('answers a list with one settled result per input, in order (Storybook >= 11.0.8)', async () => {
    await expect(double([1, -1, 3])).resolves.toEqual([
      { status: 'fulfilled', value: 2 },
      { status: 'rejected', reason: new Error('negative: -1') },
      { status: 'fulfilled', value: 6 },
    ]);
  });
});

describe('middlewareForOneOrList', () => {
  // Answers even numbers itself and hands odd ones to `next`.
  const middleware = middlewareForOneOrList(
    (next: (n: number) => Promise<string>) => async (n: number) => (n % 2 === 0 ? `ours ${n}` : next(n)),
  );

  it('passes one input to a `next` that takes one (Storybook < 11.0.8)', async () => {
    const next = vi.fn(async (n: number) => `next ${n}`);
    const run = middleware(next);
    await expect(run(2)).resolves.toBe('ours 2');
    await expect(run(3)).resolves.toBe('next 3');
    expect(next).toHaveBeenCalledWith(3);
  });

  it('calls a list-based `next` with a list and settles each input (Storybook >= 11.0.8)', async () => {
    const next = vi.fn(async (ns: readonly number[]) =>
      ns.map((n) =>
        n === 5
          ? ({ status: 'rejected', reason: new Error('downstream') } as const)
          : ({ status: 'fulfilled', value: `next ${n}` } as const),
      ),
    );
    const run = middleware(next);
    await expect(run([1, 2, 5])).resolves.toEqual([
      { status: 'fulfilled', value: 'next 1' },
      { status: 'fulfilled', value: 'ours 2' },
      { status: 'rejected', reason: new Error('downstream') },
    ]);
    expect(next).toHaveBeenCalledWith([1, 5]);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('waits for inputs still running middleware code before calling `next`', async () => {
    const slow = middlewareForOneOrList(
      (next: (n: number) => Promise<string>) => async (n: number) => {
        await new Promise((resolve) => setTimeout(resolve, n));
        return next(n);
      },
    );
    const next = vi.fn(async (ns: readonly number[]) => ns.map((n) => ({ status: 'fulfilled', value: `next ${n}` }) as const));
    await expect(slow(next)([20, 1, 10])).resolves.toEqual([
      { status: 'fulfilled', value: 'next 20' },
      { status: 'fulfilled', value: 'next 1' },
      { status: 'fulfilled', value: 'next 10' },
    ]);
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith([1, 10, 20]);
  });

  it('rejects an input that `next` gives no result for', async () => {
    const next = vi.fn(async () => []);
    const results = await middleware(next)([1, 2]);
    expect(results[0]).toEqual({ status: 'rejected', reason: expect.any(Error) });
    expect(results[0].reason.message).toMatch('answered 1 input(s) with 0 result(s)');
    expect(results[1]).toEqual({ status: 'fulfilled', value: 'ours 2' });
  });

  it('rejects every waiting input when `next` throws', async () => {
    const next = vi.fn(async () => {
      throw new Error('boom');
    });
    await expect(middleware(next)([1, 3])).resolves.toEqual([
      { status: 'rejected', reason: new Error('boom') },
      { status: 'rejected', reason: new Error('boom') },
    ]);
  });

  it('answers an empty list without calling `next`', async () => {
    const next = vi.fn();
    await expect(middleware(next)([])).resolves.toEqual([]);
    expect(next).not.toHaveBeenCalled();
  });
});
