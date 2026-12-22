import { useLingui } from "@lingui/react/macro"
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Stack,
} from "@mui/material"
import { useEffect, memo, useState } from "react"
import { PreventAutocompleteFields } from "../common/forms/PreventAutocompleteFields"
import { useForm } from "react-hook-form"
import { ErrorAlert } from "../errors/ErrorMessage"
import { ControlledTextField } from "../common/forms/ControlledTextField"
import { notify } from "../notifications/toasts"
import { signal, SIGNAL_RESET, useMutation$, useSignalValue } from "reactjrx"
import { useInsertSecret } from "./useInsertSecret"
import { encryptSecret } from "./secretsUtils"
import { from, type Observable, of, switchMap } from "rxjs"
import { useSecret } from "./useSecret"
import { useUpdateSecret } from "./useUpdateSecret"
import { CancelButton } from "../common/forms/CancelButton"

export const setupSecretDialogSignal = signal<
  | {
      openWith: true
      masterKey: string
    }
  | {
      openWith: string
      masterKey?: string
    }
  | {
      openWith: false
      masterKey: undefined
    }
>({
  default: {
    openWith: false,
    masterKey: undefined,
  },
})

const FORM_ID = "SetupSecretDialogForm"

type FormValues = {
  name: string
  value: string
}

export const SetupSecretDialog = memo(function SetupSecretDialog() {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const { t } = useLingui()
  const { openWith, masterKey } = useSignalValue(setupSecretDialogSignal)
  const [closed, setClosed] = useState(false)
  const open = !!openWith
  const { data: secret, isPending } = useSecret(
    typeof openWith === "string" ? openWith : undefined,
  )
  const isAddingNewSecret = openWith === true
  const {
    control,
    handleSubmit,
    setFocus,
    reset,
    formState: { disabled },
  } = useForm<FormValues>({
    defaultValues: {
      name: "",
      value: "",
    },
    values: {
      name: secret?.name ?? "",
      value: "",
    },
    disabled: !isAddingNewSecret && isPending,
  })
  const { mutateAsync: insertSecret } = useInsertSecret()
  const { mutateAsync: updateSecret } = useUpdateSecret()
  const {
    mutateAsync: submit,
    error: submitError,
    reset: resetSubmit,
  } = useMutation$({
    mutationFn: (data: FormValues) => {
      if (typeof openWith === "string") {
        const maybeEncryptedSecret$: Observable<{
          iv: string
          data: string
        } | null> =
          data.value !== "" && masterKey
            ? from(encryptSecret(data.value, masterKey))
            : of(null)

        return maybeEncryptedSecret$.pipe(
          switchMap((maybeEncryptedSecret) => {
            return from(
              updateSecret({
                name: data.name,
                ...(maybeEncryptedSecret && {
                  value: maybeEncryptedSecret,
                }),
                _id: openWith,
              }),
            )
          }),
        )
      }

      const encryptedSecret$ = from(encryptSecret(data.value, masterKey ?? ""))

      return encryptedSecret$.pipe(
        switchMap((encryptedSecret) => {
          return from(
            insertSecret({
              name: data.name,
              value: encryptedSecret,
            }),
          )
        }),
      )
    },
    meta: { suppressGlobalErrorToast: true },
    onSuccess: () => {
      onInnerClose()
      notify("actionSuccess")
    },
  })

  const onInnerClose = () => {
    setClosed(true)
  }

  useEffect(() => {
    void openWith

    setClosed(false)
    reset()
    resetSubmit()
  }, [openWith, reset, resetSubmit])

  return (
    <Dialog
      onClose={onInnerClose}
      open={open && !closed}
      fullWidth
      maxWidth="sm"
      onTransitionEnter={() => {
        setFocus("name")
      }}
      onTransitionExited={() => {
        if (closed) {
          setupSecretDialogSignal.update(SIGNAL_RESET)
        }
      }}
    >
      <DialogTitle>
        {isAddingNewSecret ? t`Add a new secret` : t`Update secret`}
      </DialogTitle>
      <DialogContent>
        <Stack
          component="form"
          noValidate
          autoComplete="off"
          id={FORM_ID}
          onSubmit={handleSubmit((value) => submit(value))}
          sx={{
            gap: 2,
          }}
        >
          <PreventAutocompleteFields />
          <ControlledTextField
            name="name"
            control={control}
            rules={{ required: true }}
            label={t`Name`}
            type="text"
            fullWidth
            sx={{ mt: 1 }}
          />
          <ControlledTextField
            name="value"
            control={control}
            rules={{ required: isAddingNewSecret }}
            label={t`Value`}
            placeholder="***********"
            {...(!masterKey && { disabled: true })}
            type="password"
            fullWidth
            helperText={
              isAddingNewSecret
                ? ""
                : t`Will be changed only if you provide a new value`
            }
          />
          {submitError && <ErrorAlert error={submitError} />}
        </Stack>
      </DialogContent>
      <DialogActions>
        <CancelButton onClick={onInnerClose} />
        <Button
          variant="contained"
          type="submit"
          form={FORM_ID}
          disabled={disabled}
        >
          {isAddingNewSecret
            ? t`Add`
            : t({ message: "Update", context: "edit a secret" })}
        </Button>
      </DialogActions>
    </Dialog>
  )
})
