import {
  FormControl,
  FormHelperText,
  InputLabel,
  MenuItem,
  Select,
  type SelectProps,
} from "@mui/material"
import type { ComponentProps } from "react"
import { Controller, type FieldPath, type FieldValues } from "react-hook-form"

export const ControlledSelect = <
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
  TTransformedValues = TFieldValues,
>({
  control,
  name,
  rules,
  id,
  options,
  helperText,
  ...selectProps
}: Omit<
  ComponentProps<typeof Controller<TFieldValues, TName, TTransformedValues>>,
  "render"
> &
  SelectProps<string> & {
    options: { label: string; value: string; id: string }[]
    helperText?: string
  }) => {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  return (
    <Controller
      control={control}
      name={name}
      rules={rules}
      render={({ field: { ref, value, ...rest }, fieldState }) => {
        const isOptionValue = (candidate: unknown) =>
          options.some((option) => option.value === candidate)
        const valueInOptions = Array.isArray(value)
          ? value.filter(isOptionValue)
          : isOptionValue(value)
            ? value
            : ""

        return (
          <FormControl>
            <InputLabel>{selectProps.label}</InputLabel>
            <Select
              {...rest}
              {...selectProps}
              value={valueInOptions}
              inputRef={ref}
              error={fieldState.invalid}
            >
              {options.map((option) => (
                <MenuItem key={option.id} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
            {!!helperText && <FormHelperText>{helperText}</FormHelperText>}
          </FormControl>
        )
      }}
    />
  )
}
