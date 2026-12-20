import { spawn } from "node:child_process"

import { app } from "electron"

export const desktop = [app, spawn]
