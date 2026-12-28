import { Trans, useLingui } from "@lingui/react/macro"
import { Button, Stack, styled, Typography } from "@mui/material"

const ConnectStack = styled(Stack)(function styleConnectStack({ theme }) {
  return {
    alignItems: "center",
    gap: theme.spacing(2),
    padding: theme.spacing(3, 2),
    textAlign: "center",
  }
})

export type ConnectPromptProps = {
  onConnect: () => void
  isConnecting: boolean
  isDisabled: boolean
  error?: string
}

export function ConnectPrompt({
  onConnect,
  isConnecting,
  isDisabled,
  error,
}: ConnectPromptProps) {
  const { t } = useLingui()

  return (
    <ConnectStack>
      <Typography
        variant="body2"
        sx={{ color: error ? "error.main" : "text.secondary" }}
      >
        {error ??
          t`Connect to see the tree of what this sync covers, and to pick folders and files.`}
      </Typography>
      <Button
        variant="contained"
        disabled={isDisabled}
        loading={isConnecting}
        onClick={onConnect}
      >
        <Trans>Connect</Trans>
      </Button>
    </ConnectStack>
  )
}
