/** A guess the Agent will make, as `will` scripted it. */
type Guess = { text: string | Error; held: boolean }

/**
 * The Fake Runtime's guesses at a person's next Prompt (Suggested Prompts),
 * waiting in order, and every Session it was asked to guess in. With none
 * scripted, it has no guess.
 */
export class FakeGuesses {
  /** Every Session its Agent was asked to guess the next Prompt in. */
  readonly guessed: string[] = []
  private readonly waiting: Guess[] = []
  private readonly held: (() => void)[] = []

  /**
   * The next guess: `text`, or failing with `text` if it's an Error;
   * `held`, it comes only when `let` says.
   */
  readonly will = (
    text: string | Error,
    { held = false }: { held?: boolean } = {}
  ) => {
    this.waiting.push({ text, held })
  }

  /** Every guess held back comes now. */
  readonly let = () => {
    for (const release of this.held.splice(0)) release()
  }

  /** The Agent's guess in `sessionId`, as it was scripted. */
  async guess(sessionId: string) {
    this.guessed.push(sessionId)
    const guess = this.waiting.shift()
    if (!guess) return null
    if (guess.held) await new Promise<void>((go) => this.held.push(go))
    if (guess.text instanceof Error) throw guess.text
    return guess.text
  }
}
