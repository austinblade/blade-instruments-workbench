/** Maximum characters kept per Terminal for replay on reattach (128 KiB). */
export const DEFAULT_MAX_SCROLLBACK = 128 * 1024

/**
 * Bounded tail buffer of terminal output chunks, kept in order so a
 * reattaching Client sees recent output without unbounded memory growth.
 */
export class ScrollbackBuffer {
  private readonly maxChars: number
  private chunks: string[] = []
  private length = 0

  constructor(maxChars = DEFAULT_MAX_SCROLLBACK) {
    this.maxChars = Math.max(1, maxChars)
  }

  append(chunk: string): void {
    if (!chunk) return
    if (chunk.length >= this.maxChars) {
      this.chunks = [chunk.slice(-this.maxChars)]
      this.length = this.maxChars
      return
    }
    this.chunks.push(chunk)
    this.length += chunk.length
    while (this.length > this.maxChars && this.chunks.length > 0) {
      const overflow = this.length - this.maxChars
      const first = this.chunks[0]!
      if (first.length <= overflow) {
        this.chunks.shift()
        this.length -= first.length
      } else {
        this.chunks[0] = first.slice(overflow)
        this.length -= overflow
      }
    }
  }

  read(): string {
    return this.chunks.join("")
  }

  clear(): void {
    this.chunks = []
    this.length = 0
  }
}
