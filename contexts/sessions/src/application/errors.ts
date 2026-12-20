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
