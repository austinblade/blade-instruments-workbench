/** The Workbench's mark, over the New Session Composer. */
export function WorkbenchMark() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 48 48"
      className="mx-auto mb-6 size-12 text-muted-foreground"
    >
      <rect
        x="6"
        y="6"
        width="36"
        height="36"
        fill="none"
        stroke="currentColor"
      />
      <path d="M6 18h36M18 18v24" fill="none" stroke="currentColor" />
      <rect x="10" y="10" width="4" height="4" fill="currentColor" />
    </svg>
  )
}
