/*
 * Small things the runtime does with a pi child that aren't its Sessions'
 * story: waiting a bounded time.
 */

/** `promise`, unless it takes longer than `ms`. */
export function within<T>(promise: Promise<T>, ms: number, message: string) {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms)
    }),
  ]).finally(() => clearTimeout(timer))
}
