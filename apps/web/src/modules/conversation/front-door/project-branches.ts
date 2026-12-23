import { useEffect, useState } from "react"

import { useHost } from "@/modules/connection"

/**
 * The Project's current branch and its local branches, as the Host reports
 * them; `loading` until it has, so nothing reads the last Project's.
 */
export function useProjectBranches(project: string | undefined) {
  const host = useHost()
  const [state, setState] = useState<{
    project: string | undefined
    current: string | null
    branches: string[]
  }>({ project: undefined, current: null, branches: [] })
  useEffect(() => {
    if (!project) return
    let active = true
    Promise.all([
      host.projectBranch(project).catch(() => null),
      host.listBranches(project).catch(() => ({ current: null, branches: [] })),
    ]).then(([head, list]) => {
      if (!active) return
      const current = list.current ?? head
      const branches = list.branches.length
        ? list.branches
        : current
          ? [current]
          : []
      setState({ project, current, branches })
    })
    return () => {
      active = false
    }
  }, [host, project])
  if (state.project !== project)
    return { current: null, branches: [], loading: !!project }
  return { current: state.current, branches: state.branches, loading: false }
}
