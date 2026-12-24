// Why a use case refuses: each says so in words a person can act on.

export class UnknownSession extends Error {
  constructor(id: string) {
    super(`There is no Session ${id} on this Host`)
  }
}

export class CannotResume extends Error {
  constructor(cause: unknown) {
    super(
      `This Session's Agent can't be resumed: ${(cause as Error).message ?? cause}`,
      { cause }
    )
  }
}

export class NotWaiting extends Error {
  constructor() {
    super("That Prompt isn't waiting any more: the Agent has it.")
  }
}

export class EmptyPrompt extends Error {
  constructor() {
    super("A Prompt needs text or an Attachment.")
  }
}

export class TooLarge extends Error {
  constructor(name: string) {
    super(`${name} is over 256 KB: mention it with @ instead.`)
  }
}

export class NoSuchAgent extends Error {
  constructor(name: string) {
    super(`There is no Agent "${name}" to start a Session as.`)
  }
}

export class OverWindow extends Error {
  constructor(name: string, window: number) {
    super(
      `${name} holds ${Math.round(window / 1000)}k tokens of context: its Context Budget can't be more.`
    )
  }
}

export class Compacting extends Error {
  constructor() {
    super("The Agent is compacting already.")
  }
}
