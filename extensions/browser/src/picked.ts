import type { PickedElement } from "@workbench/extension-api"

/** A picked element's file name: its tag and classes, `button.primary.html`. */
export function pickedName({ html }: Pick<PickedElement, "html">) {
  const [open = ""] = /^<[^>]*>/.exec(html) ?? []
  const tag = /^<([\w-]+)/.exec(open)?.[1] ?? "element"
  const classes = /\sclass="([^"]*)"/.exec(open)?.[1] ?? ""
  const plain = classes
    .split(/\s+/)
    .filter((name) => /^[a-z][\w-]*$/i.test(name))
  return [tag, ...plain.slice(0, 2), "html"].join(".")
}

/** What was picked, as the Agent reads it: where it is, its HTML, its styles. */
export function pickedHtml(picked: PickedElement) {
  const { url, selector, size, html, truncated, styles } = picked
  const rules = Object.entries(styles).map(
    ([name, value]) => `  ${name}: ${value};`
  )
  return [
    `<!-- ${url} -->`,
    `<!-- ${selector} (${size.width}×${size.height}) -->`,
    html,
    ...(truncated ? ["<!-- … cut at 4 KB -->"] : []),
    ...(rules.length
      ? ["<style>", `${selector} {`, ...rules, "}", "</style>"]
      : []),
  ].join("\n")
}

/** What was picked, as files for the Composer: its HTML, and its picture. */
export function pickedFiles(picked: PickedElement): File[] {
  const name = pickedName(picked)
  const html = new File([pickedHtml(picked)], name, { type: "text/html" })
  if (!picked.picture) return [html]
  const bytes = Uint8Array.from(atob(picked.picture), (c) => c.charCodeAt(0))
  const picture = name.replace(/html$/, "png")
  return [html, new File([bytes], picture, { type: "image/png" })]
}
