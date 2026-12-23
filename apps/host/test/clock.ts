import type { Clock } from "@workbench/sessions"

/*
 * The Host's clock in a `@host` Scenario: the system's, which a step can
 * move forward, so a time limit of minutes runs out at once. A timer fires
 * on time or when the clock passes it, whichever comes first.
 */
export class TestClock implements Clock {
  private ahead = 0
  private readonly timers = new Set<{ due: number; fire(): void }>()

  now = () => Date.now() + this.ahead

  after(ms: number, call: () => void) {
    const timer = {
      due: this.now() + ms,
      fire: () => {
        clearTimeout(real)
        if (this.timers.delete(timer)) call()
      },
    }
    const real = setTimeout(timer.fire, ms)
    this.timers.add(timer)
    return () => {
      clearTimeout(real)
      this.timers.delete(timer)
    }
  }

  /** `ms` pass at once: every timer due by then fires. */
  pass(ms: number) {
    this.ahead += ms
    for (const timer of [...this.timers])
      if (timer.due <= this.now()) timer.fire()
  }
}
