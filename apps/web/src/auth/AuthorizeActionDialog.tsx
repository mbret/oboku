import { Trans, useLingui } from "@lingui/react/macro"
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
} from "@mui/material"
import { useEffect } from "react"
import { Controller, useForm } from "react-hook-form"
import { ControlledTextField } from "../common/forms/ControlledTextField"
import { signal, useMutation$, useSignalValue } from "reactjrx"
import { type Observable, from, map, mergeMap, of } from "rxjs"
import { getLatestDatabase } from "../rxdb/RxDbProvider"
import { getSettings } from "../settings/dbHelpers"
import { CancelError } from "../errors/errors.shared"
import { validateMasterKeyFn } from "../secrets/useValidateMasterKey"
import { useSettings } from "../settings/useSettings"
import { CancelButton } from "../common/forms/CancelButton"

const FORM_ID = "LockActionBehindUserPasswordDialog"

type Inputs = {
  password: string
  isRemembered: boolean
}

const TEMP_AUTH_DURATION_MINUTES = 10
const TEMP_AUTH_DURATION_MS = TEMP_AUTH_DURATION_MINUTES * 60 * 1000

let temporaryMasterKey: { key: string; expiresAt: number } | undefined

/** Clears the temporary master key (e.g. on sign-out). */
export const clearTemporaryMasterKey = () => {
  temporaryMasterKey = undefined
}

const getRememberedMasterKey = () =>
  temporaryMasterKey && temporaryMasterKey.expiresAt > Date.now()
    ? temporaryMasterKey.key
    : undefined

/** Whether a protected action runs now without asking for the app password. */
export const isMasterKeyRemembered = () =>
  getRememberedMasterKey() !== undefined

const actionSignal = signal<
  { action: (masterKey: string) => void; onCancel?: () => void } | undefined
>({})

export const authorizeAction = (
  action: (masterKey: string) => void,
  onCancel?: () => void,
) => {
  const rememberedMasterKey = getRememberedMasterKey()
  if (rememberedMasterKey) {
    action(rememberedMasterKey)
    return
  }
  actionSignal.update({
    action,
    onCancel,
  })
}

export const authorizeActionObservable = () => {
  const rememberedMasterKey = getRememberedMasterKey()
  if (rememberedMasterKey) {
    return of(rememberedMasterKey)
  }
  return from(
    new Promise<string>((resolve, reject) =>
      authorizeAction(resolve, () => reject(new CancelError())),
    ),
  )
}

export function useWithAuthorization() {
  return function withAuthorization<T>(stream: Observable<T>) {
    return stream.pipe(
      mergeMap((data) =>
        getLatestDatabase().pipe(
          mergeMap((db) => getSettings(db)),
          mergeMap((settings) =>
            settings?.masterEncryptionKey
              ? authorizeActionObservable().pipe(map(() => data))
              : of(data),
          ),
        ),
      ),
    )
  }
}

export const AuthorizeActionDialog = () => {
  // Reassigns module-scope state from inside the component.
  // TODO: move that state out of module scope, then drop this opt-out.
  "use no memo"

  const { t } = useLingui()
  const { action, onCancel = () => {} } = useSignalValue(actionSignal) ?? {}
  const open = !!action
  const { control, handleSubmit, setFocus, setError, reset } = useForm<Inputs>({
    defaultValues: {
      password: "",
      isRemembered: true,
    },
  })
  const settings = useSettings()
  const hasNotSetPassword = !settings.data?.masterEncryptionKey
  const { mutate: submitAuthorization, reset: resetSubmitMutation } =
    useMutation$({
      mutationFn: (input: { password: string; isRemembered: boolean }) =>
        validateMasterKeyFn(input.password),
      meta: { suppressGlobalErrorToast: true },
      onSuccess: (masterKey, variables) => {
        if (variables.isRemembered) {
          temporaryMasterKey = {
            key: masterKey,
            expiresAt: Date.now() + TEMP_AUTH_DURATION_MS,
          }
        }
        onClose()
        action?.(masterKey)
      },
      onError: () => {
        setError("password", {
          message: t({ message: "Invalid", context: "wrong password" }),
        })
      },
    })

  const onClose = () => {
    actionSignal.update(undefined)
  }

  const _onCancel = () => {
    onCancel()
    onClose()
  }

  useEffect(() => {
    reset()
    resetSubmitMutation()

    if (open) {
      setTimeout(() => {
        setFocus("password")
      })
    }
  }, [open, resetSubmitMutation, reset, setFocus])

  return (
    <Dialog
      onClose={() => {
        _onCancel()
      }}
      open={open}
    >
      <DialogTitle>
        {hasNotSetPassword
          ? t`Master Password required`
          : t`Authorization required`}
      </DialogTitle>
      <DialogContent>
        <DialogContentText>
          {hasNotSetPassword
            ? t`To continue with this action, please initialize your Master Password first`
            : t`This action requires explicit authorization. Please enter your Master Password to continue.`}
        </DialogContentText>
        {!hasNotSetPassword && (
          <form
            noValidate
            id={FORM_ID}
            onSubmit={handleSubmit((data) => {
              submitAuthorization({
                password: data.password,
                isRemembered: data.isRemembered,
              })
            })}
          >
            <ControlledTextField
              name="password"
              control={control}
              rules={{ required: true }}
              label={t`Password`}
              type="password"
              fullWidth
              margin="normal"
              autoComplete="current-password"
            />
            <Controller
              name="isRemembered"
              control={control}
              render={({ field }) => (
                <FormControlLabel
                  control={
                    <Checkbox checked={field.value} onChange={field.onChange} />
                  }
                  label={t`Remember for ${TEMP_AUTH_DURATION_MINUTES} minutes`}
                />
              )}
            />
          </form>
        )}
      </DialogContent>
      <DialogActions>
        <CancelButton onClick={_onCancel} />
        {!hasNotSetPassword && (
          <Button
            color="primary"
            variant="contained"
            type="submit"
            form={FORM_ID}
          >
            <Trans>Authorize</Trans>
          </Button>
        )}
      </DialogActions>
    </Dialog>
  )
}
