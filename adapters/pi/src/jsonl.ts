/*
 * pi's framing (adr/0004): one JSON object per record, ended by LF. A
 * record is split on LF only, with one CR before it stripped, and never by
 * Node's `readline`, which also splits on U+2028 and U+2029: both are valid
 * inside a JSON string.
 */

/** Turns stdout's bytes into whole lines, however the bytes were chunked. */
export class LineSplitter {
  private readonly decoder = new TextDecoder("utf-8")
  private pending = ""

  /** The lines `chunk` completes, without their LF (or CRLF). */
  push(chunk: Uint8Array): string[] {
    this.pending += this.decoder.decode(chunk, { stream: true })
    const lines = this.pending.split("\n")
    this.pending = lines.pop() ?? ""
    return lines.map((line) => (line.endsWith("\r") ? line.slice(0, -1) : line))
  }
}

/** One record, framed for pi's stdin. */
export const frame = (record: object) => `${JSON.stringify(record)}\n`
