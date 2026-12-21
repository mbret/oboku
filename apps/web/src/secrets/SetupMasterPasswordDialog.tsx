import { useLingui } from "@lingui/react/macro"
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
} from "@mui/material"
import { useEffect, memo } from "react"
import { useSettings } from "../settings/useSettings"
import { PreventAutocompleteFields } from "../common/forms/PreventAutocompleteFields"
import { useForm } from "react-hook-form"
import { useUpdateMasterKey } from "./useUpdateMasterKey"
import { ErrorAlert } from "../errors/ErrorMessage"
import { ControlledTextField } from "../common/forms/ControlledTextField"
import { notify } from "../notifications/toasts"
import { CancelButton } from "../common/forms/CancelButton"

const FORM_ID = "SetupContentsPasswordDialogForm"

type Inputs = {
  masterPassword: string
  currentPassword: string
}

export const SetupMasterPasswordDialog = memo(
  function SetupMasterPasswordDialog({
    onClose,
    open,
  }: {
    open: boolean
    onClose: () => void
  }) {
    // react-hook-form is on React Compiler's incompatible-library list.
    // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
    "use no memo"

    const { t } = useLingui()
    const { data: accountSettings } = useSettings()
    const { control, handleSubmit, setFocus, reset } = useForm<Inputs>({
      defaultValues: {
        currentPassword: "",
        masterPassword: "",
      },
    })
    const hasPassword = !!accountSettings?.masterEncryptionKey
    const {
      mutate: updatePassword,
      error: updatePasswordError,
      reset: resetUpdatePassword,
    } = useUpdateMasterKey({
      meta: { suppressGlobalErrorToast: true },
    })

    const onInnerClose = () => {
      onClose()
    }

    useEffect(() => {
      reset()
      resetUpdatePassword()

      if (open) {
        setTimeout(() => {
          setFocus("currentPassword")
        })
      }
    }, [open, reset, resetUpdatePassword, setFocus])

    return (
      <Dialog onClose={onInnerClose} open={open} fullWidth maxWidth="sm">
        <DialogTitle>
          {hasPassword
            ? t`Change Master Password`
            : t`Initialize Master Password`}
        </DialogTitle>
        <DialogContent>
          <form
            noValidate
            autoComplete="off"
            id={FORM_ID}
            onSubmit={handleSubmit((data) => {
              updatePassword(
                {
                  newPassword: data.masterPassword,
                  oldPassword: data.currentPassword,
                },
                {
                  onSuccess: () => {
                    onInnerClose()
                    notify("actionSuccess")
                  },
                },
              )
            })}
          >
            <PreventAutocompleteFields />
            {hasPassword && (
              <ControlledTextField
                name="currentPassword"
                control={control}
                rules={{ required: true, minLength: 4 }}
                label={t`Current Password`}
                type="password"
                autoComplete="current-password"
                fullWidth
                margin="normal"
              />
            )}
            <ControlledTextField
              name="masterPassword"
              control={control}
              rules={{ required: true, minLength: 4 }}
              label={t`Password`}
              type="password"
              autoComplete="new-password"
              fullWidth
              margin="normal"
            />
            {updatePasswordError && <ErrorAlert error={updatePasswordError} />}
          </form>
        </DialogContent>
        <DialogActions>
          <CancelButton onClick={onInnerClose} variant="outlined" />
          <Button variant="contained" type="submit" form={FORM_ID}>
            {hasPassword
              ? t({ message: "Change", context: "master password" })
              : t({ message: "Initialize", context: "master password" })}
          </Button>
        </DialogActions>
      </Dialog>
    )
  },
)
