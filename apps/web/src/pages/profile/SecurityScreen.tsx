import { useLingui } from "@lingui/react/macro"
import { memo, useState } from "react"
import { TopBarNavigation } from "../../navigation/TopBarNavigation"
import { ListItemButton, ListItemText } from "@mui/material"
import { useSettings } from "../../settings/useSettings"
import { SetupMasterPasswordDialog } from "../../secrets/SetupMasterPasswordDialog"
import { useRemoveMasterKey } from "../../secrets/useRemoveMasterKey"
import { PageContainer } from "../../common/PageContainer"
import { PageSection } from "../../common/PageSection"
import { Page } from "../../common/Page"

export const SecurityScreen = memo(function SecurityScreen() {
  const { t } = useLingui()
  const { data: accountSettings } = useSettings()
  const [
    isEditContentPasswordDialogOpened,
    setIsEditContentPasswordDialogOpened,
  ] = useState(false)
  const { mutate: removeMasterKey } = useRemoveMasterKey()

  return (
    <>
      <Page bottomGutter={false}>
        <TopBarNavigation title={t`Security`} />
        <PageContainer disableGutters>
          <PageSection>
            <ListItemButton
              onClick={() => {
                setIsEditContentPasswordDialogOpened(true)
              }}
            >
              <ListItemText
                primary={
                  accountSettings?.masterEncryptionKey
                    ? t`Change Master Password`
                    : t`Initialize my Master Password`
                }
                secondary={t`This password is used to authorize sensitive actions, register secrets, etc.`}
              />
            </ListItemButton>
          </PageSection>
          <PageSection title={t`Danger zone`} tone="danger">
            {!!accountSettings?.masterEncryptionKey && (
              <ListItemButton
                onClick={() => {
                  removeMasterKey()
                }}
              >
                <ListItemText
                  primary={t`Remove Master Password`}
                  secondary={t`Last resort if you really lost your password`}
                />
              </ListItemButton>
            )}
          </PageSection>
        </PageContainer>
      </Page>
      <SetupMasterPasswordDialog
        open={isEditContentPasswordDialogOpened}
        onClose={() => setIsEditContentPasswordDialogOpened(false)}
      />
    </>
  )
})
