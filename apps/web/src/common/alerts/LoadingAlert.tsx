import { Alert } from "@mui/material"
import type { types } from "./types"

export function LoadingAlert(props: types) {
  return <Alert severity="info" {...props} />
}
