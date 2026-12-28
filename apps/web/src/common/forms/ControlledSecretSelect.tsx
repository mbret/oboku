import { useLingui } from "@lingui/react/macro"
import { KeyRounded } from "@mui/icons-material"
import {
  InputAdornment,
  MenuItem,
  TextField,
  type TextFieldProps,
} from "@mui/material"
import type { ComponentProps } from "react"
import { Controller, type FieldPath, type FieldValues } from "react-hook-form"
import { useSecrets } from "../../secrets/useSecrets"
import { errorToHelperText } from "./errorToHelperText"

export const ControlledSecretSelect = <
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
  TTransformedValues = TFieldValues,
>({
  control,
  name,
  rules,
  helperText,
  slotProps = {
    input: {
      startAdornment: (
        <InputAdornment position="start">
          <KeyRounded />
        </InputAdornment>
      ),
    },
  },
  ...selectProps
}: Omit<
  ComponentProps<typeof Controller<TFieldValues, TName, TTransformedValues>>,
  "render"
> &
  TextFieldProps) => {
  // React Compiler cannot lower this function yet, so it bails out here.
  // TODO: re-check on a newer React Compiler; drop this opt-out once it compiles.
  "use no memo"

  const { i18n, t } = useLingui()
  const { data: secrets = [] } = useSecrets()

  const options = secrets.map((secret) => ({
    label: secret.name,
    value: secret._id,
    id: secret._id,
  }))

  return (
    <Controller
      control={control}
      name={name}
      rules={rules}
      render={({ field: { ref, ...rest }, fieldState }) => {
        return (
          <TextField
            {...rest}
            {...selectProps}
            select
            inputRef={ref}
            slotProps={slotProps}
            error={fieldState.invalid}
            helperText={
              fieldState.invalid
                ? errorToHelperText(fieldState.error, { i18n })
                : (helperText ?? t`Select a secret to use`)
            }
          >
            {options.map((option) => (
              <MenuItem key={option.id} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </TextField>
        )
      }}
    />
  )
}
