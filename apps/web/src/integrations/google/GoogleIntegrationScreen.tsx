import type { MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import {
  Button,
  IconButton,
  ListItem,
  ListItemText,
  Stack,
} from "@mui/material"
import { useSignalValue } from "reactjrx"
import { gapiSignal, useLoadGapi } from "./googleDrivePlugin/lib/gapi"
import { gsiSignal } from "./gsi"
import {
  clearGoogleAccessToken,
  googleAccessTokenSignal,
  getTokenExpirationDate,
} from "./auth"
import { DeleteRounded } from "@mui/icons-material"
import { Page } from "../../common/Page"
import { PageContainer } from "../../common/PageContainer"
import { PageSection } from "../../common/PageSection"
import { TopBarNavigation } from "../../navigation/TopBarNavigation"
import { GoogleConnectionSection } from "./connection/GoogleConnectionSection"
import { shortDateTimeFormat } from "../../common/date/dateTimeFormat"
import { formatDate } from "../../i18n/format"

const SCRIPT_STATE_LABELS = {
  loading: msg({ message: "Loading", context: "Google script state" }),
  loaded: msg({ message: "Loaded", context: "Google script state" }),
} satisfies Record<"loading" | "loaded", MessageDescriptor>

export function GoogleIntegrationScreen() {
  const { t, i18n } = useLingui()
  const gapi = useSignalValue(gapiSignal)
  const gsi = useSignalValue(gsiSignal)
  const accessToken = useSignalValue(googleAccessTokenSignal)
  const { mutate } = useLoadGapi()

  const createdAt =
    accessToken && formatDate(accessToken.created_at, shortDateTimeFormat, i18n)
  const expiresAt =
    accessToken &&
    formatDate(getTokenExpirationDate(accessToken), shortDateTimeFormat, i18n)
  const gapiState = i18n._(SCRIPT_STATE_LABELS[gapi.state])
  const gapiError = gapi.error
  const gsiState = i18n._(SCRIPT_STATE_LABELS[gsi.state])

  return (
    <Page bottomGutter={false}>
      <TopBarNavigation title="Google" showBack />
      <PageContainer disableGutters>
        <Stack>
          <PageSection title={t`Google scripts`}>
            <ListItem>
              <ListItemText
                primary="Google API"
                secondary={
                  gapiError
                    ? t`${gapiState}. Error: ${gapiError}`
                    : `${gapiState}.`
                }
              />
            </ListItem>
            <ListItem>
              <ListItemText
                primary="Google GSI API"
                secondary={`${gsiState}.`}
              />
            </ListItem>
            <ListItem
              secondaryAction={
                !accessToken ? undefined : (
                  <IconButton
                    edge="end"
                    aria-label={t`Delete`}
                    onClick={clearGoogleAccessToken}
                  >
                    <DeleteRounded />
                  </IconButton>
                )
              }
            >
              <ListItemText
                primary={t`Auth token`}
                secondary={
                  createdAt && expiresAt
                    ? t`Created at ${createdAt} and expires at ${expiresAt}`
                    : t`No access token active`
                }
              />
            </ListItem>
          </PageSection>
          <Stack
            sx={{
              px: 2,
              alignItems: "flex-start",
            }}
          >
            <Button
              onClick={function forceReloadGoogleApiScript() {
                mutate()
              }}
              disabled={!!gapi.gapi}
            >
              <Trans>Force reload Google API script</Trans>
            </Button>
          </Stack>
          <GoogleConnectionSection />
        </Stack>
      </PageContainer>
    </Page>
  )
}
