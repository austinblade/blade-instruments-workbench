/**
 * Focus `element` as it appears, as a ref: `ref={takeFocus}`. Not while
 * I'm writing in a field, so something that arrives, like a Question,
 * can't take the keys I'm typing.
 */
export function takeFocus(element: HTMLElement | null) {
  const active = document.activeElement
  if (!element || (active instanceof HTMLElement && writing(active))) return
  element.focus()
}

const writing = (el: HTMLElement) =>
  el.isContentEditable ||
  el instanceof HTMLTextAreaElement ||
  (el instanceof HTMLInputElement &&
    !["button", "checkbox", "radio", "submit", "reset"].includes(el.type))
