import { cn } from "@/lib/utils"

/**
 * Provider logos, bundled so the picker never reaches the network:
 * `<lab>.svg` from models.dev's `/logos/<id>.svg`, drawn in black, and
 * `<lab>-color.svg` from LobeHub's icon set (`@lobehub/icons-static-svg`)
 * for the labs with colours. Anthropic's is Claude's starburst and Google's
 * Gemini's, since it is the models they stand for. Ported from driver.
 */
const LOGOS = import.meta.glob<string>("./provider-logos/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
})

/** Provider ids that sell another lab's models, or are another door to it. */
const ALIASES: Record<string, string> = {
  "claude-bridge": "anthropic",
  "openai-codex": "openai",
  "google-ai-ultra": "google",
  "google-vertex": "google",
  "google-gemini-cli": "google",
  "google-antigravity": "google",
  "kimi-coding": "moonshotai",
  "moonshotai-cn": "moonshotai",
  "zai-coding-cn": "zai",
  qwen: "alibaba",
  "qwen-token-plan": "alibaba",
  "qwen-token-plan-cn": "alibaba",
  "qwen-token-plan-individual": "alibaba",
  "qwen-token-plan-individual-cn": "alibaba",
  azure: "microsoft",
}

/** A provider's logo, if we have one; `mono` is drawn black, so dark inverts it. */
function logo(id: string): { src: string; mono: boolean } | undefined {
  const lab = ALIASES[id] ?? id
  const color = LOGOS[`./provider-logos/${lab}-color.svg`]
  if (color) return { src: color, mono: false }
  const mono = LOGOS[`./provider-logos/${lab}.svg`]
  return mono ? { src: mono, mono: true } : undefined
}

/**
 * A Model Provider's mark: its logo where we have one, else the first
 * letter of its name in a box (a local server, a new lab).
 */
export function ProviderMark({ id, name }: { id: string; name: string }) {
  const found = logo(id)
  if (found)
    return (
      <img
        alt=""
        data-mark="logo"
        src={found.src}
        width={16}
        height={16}
        className={cn("size-4 shrink-0", found.mono && "dark:invert")}
      />
    )
  return (
    <span
      aria-hidden="true"
      data-mark="letter"
      className="grid size-4 shrink-0 place-items-center border border-rule font-pixel text-pixel-label text-graphite uppercase"
    >
      {name.charAt(0)}
    </span>
  )
}
