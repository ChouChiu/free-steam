export type LimitFunction = <T>(fn: () => Promise<T> | T) => Promise<T>;

export function createLimiter(concurrency: number): LimitFunction {
  const limit = Math.max(1, Math.trunc(concurrency));
  let active = 0;
  const queue: (() => void)[] = [];

  const next = () => {
    active--;
    const run = queue.shift();
    if (run) run();
  };

  return <T>(fn: () => Promise<T> | T): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const execute = () => {
        active++;
        Promise.resolve().then(fn).then(resolve, reject).finally(next);
      };
      if (active < limit) execute();
      else queue.push(execute);
    });
}
