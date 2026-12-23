/**
 * A captured line's JSON replacer: what changes from run to run (the temp
 * folder, the fake model's port, ids, times, the system prompt) as fixed
 * stand-ins, so transcripts compare across runs.
 */
export const steady =
  (root: string, baseUrl: string) => (key: string, value: unknown) => {
    // The system prompt is installation-dependent and isn't translated.
    if (
      value &&
      typeof value === "object" &&
      "role" in value &&
      value.role === "system"
    )
      return { role: "system", content: "<system prompt>" }
    if (typeof value === "number" && /timestamp|duration|elapsed/i.test(key))
      return 0
    if (typeof value !== "string") return value
    return value
      .replaceAll(root, "<tmp>")
      .replaceAll(baseUrl, "http://127.0.0.1:<port>/v1")
      .replace(
        /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi,
        "00000000-0000-4000-8000-000000000000"
      )
      .replace(
        /\d{4}-\d\d-\d\dT\d\d[:_-]\d\d[:_-]\d\d[.-]\d{3}Z/g,
        "2000-01-01T00-00-00.000Z"
      )
  }
