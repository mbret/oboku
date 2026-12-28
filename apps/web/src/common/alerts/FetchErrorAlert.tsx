import { Alert } from "@mui/material"
import type { types } from "./types"

export function FetchErrorAlert(props: types) {
  return <Alert severity="error" {...props} />
}
