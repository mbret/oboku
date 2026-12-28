import { Trans, useLingui } from "@lingui/react/macro"
import { Alert } from "@mui/material"
import { TextField } from "./TextField"

export function GeneratedPasswordField({ password }: { password: string }) {
  const { t } = useLingui()

  return (
    <>
      <TextField
        label={t`Password`}
        value={password}
        copyable
        fullWidth
        slotProps={{ input: { readOnly: true } }}
      />
      <Alert severity="warning">
        <Trans>Copy this password now: it is not shown again.</Trans>
      </Alert>
    </>
  )
}
