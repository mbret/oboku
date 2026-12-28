import { Alert } from "@mui/material"
import type { types } from "./types"

export function UnavailableAlert(props: types) {
  return <Alert severity="warning" {...props} />
}
