import { PlusIcon } from "lucide-react"
import { useRef } from "react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

/**
 * The Composer's +: the ways to add to a Prompt, for whoever doesn't know
 * the keys: attach files, mention one, or name a Skill. Images go only to
 * a model that sees them.
 */
export function AddMenu({
  images,
  attach,
  mention,
  skill,
}: {
  /** Whether the model sees images. */
  images: boolean
  attach: (files: File[]) => void
  /** Start a mention of a file in the Project, as typing @ does. */
  mention: () => void
  /** Start naming a Skill, as typing / at the start does. */
  skill: () => void
}) {
  const picker = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        accept={images ? "image/*,text/*,*" : "text/*,*"}
        onChange={(event) => {
          attach([...(event.target.files ?? [])])
          event.target.value = ""
        }}
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Add to this Prompt"
            title="Add"
            // The field is filled with what a ghost button hovers to.
            className="hover:bg-background"
          >
            <PlusIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          // The Composer's field takes the focus back, for what comes next.
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <DropdownMenuItem onSelect={() => picker.current?.click()}>
            {images ? "Images or text files…" : "Text files…"}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={mention}>
            A file in this Project
            <DropdownMenuShortcut aria-hidden>@</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={skill}>
            A skill
            <DropdownMenuShortcut aria-hidden>/</DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
