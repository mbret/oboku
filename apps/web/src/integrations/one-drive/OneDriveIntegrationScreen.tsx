import { useLingui } from "@lingui/react/macro"
import { DeleteRounded } from "@mui/icons-material"
import { IconButton, ListItem, ListItemText } from "@mui/material"
import { useSignalValue } from "reactjrx"
import {
  clearOneDriveSession,
  msalAccountSignal,
} from "./oneDrivePlugin/auth/auth"
import { Page } from "../../common/Page"
import { PageContainer } from "../../common/PageContainer"
import { PageSection } from "../../common/PageSection"
import { TopBarNavigation } from "../../navigation/TopBarNavigation"

export function OneDriveIntegrationScreen() {
  const { t } = useLingui()
  const account = useSignalValue(msalAccountSignal)
  const accountLabel = account
    ? account.username || account.name || t`Connected OneDrive account`
    : t`No active OneDrive session`

  return (
    <Page bottomGutter={false}>
      <TopBarNavigation title="OneDrive" showBack />
      <PageContainer disableGutters>
        <PageSection>
          <ListItem
            secondaryAction={
              account ? (
                <IconButton
                  edge="end"
                  aria-label={t`Clear OneDrive session`}
                  onClick={function clearSession() {
                    void clearOneDriveSession()
                  }}
                >
                  <DeleteRounded />
                </IconButton>
              ) : undefined
            }
          >
            <ListItemText
              primary={t`Current session`}
              secondary={accountLabel}
            />
          </ListItem>
        </PageSection>
      </PageContainer>
    </Page>
  )
}
