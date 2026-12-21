import { useEffect, useRef, useState, type DragEvent } from "react"

const carriesFiles = (event: DragEvent | globalThis.DragEvent) =>
  event.dataTransfer?.types.includes("Files") ?? false

/**
 * The Composer as somewhere to drop files: whether files are over it, and
 * the handlers that take them. A file dropped anywhere else in the window
 * is ignored, so the Workbench never navigates away to it.
 */
export function useDropZone(take: (files: File[]) => void) {
  const [over, setOver] = useState(false)
  // Entering a child leaves its parent: count, so only the last leave counts.
  const depth = useRef(0)

  useEffect(() => {
    const ignore = (event: globalThis.DragEvent) => {
      if (carriesFiles(event)) event.preventDefault()
    }
    window.addEventListener("dragover", ignore)
    window.addEventListener("drop", ignore)
    return () => {
      window.removeEventListener("dragover", ignore)
      window.removeEventListener("drop", ignore)
    }
  }, [])

  return {
    over,
    handlers: {
      onDragEnter(event: DragEvent) {
        if (!carriesFiles(event)) return
        depth.current++
        setOver(true)
      },
      onDragOver(event: DragEvent) {
        if (carriesFiles(event)) event.preventDefault()
      },
      onDragLeave() {
        depth.current = Math.max(0, depth.current - 1)
        if (depth.current === 0) setOver(false)
      },
      onDrop(event: DragEvent) {
        if (!carriesFiles(event)) return
        event.preventDefault()
        depth.current = 0
        setOver(false)
        take([...event.dataTransfer.files])
      },
    },
  }
}
