import { Trans, useLingui } from "@lingui/react/macro"
import { Add } from "@mui/icons-material"
import {
  Button,
  FormControl,
  FormHelperText,
  FormLabel,
  Stack,
  styled,
} from "@mui/material"
import { useFieldArray } from "react-hook-form"
import { useBookOptimize } from "../BookOptimizeProvider"
import { useIsApplyingLocally } from "../apply/useApplyLocally"
import { IdentifierField } from "./identifiers/IdentifierField"
import { hasWritableMetadataTarget } from "./identifiers/containers"
import { DEFAULT_IDENTIFIER_SCHEME } from "./identifiers/schemes"

const IdentifiersFormHelperText = styled(FormHelperText)(({ theme }) => ({
  margin: theme.spacing(1, 0),
}))

const AddIdentifierButton = styled(Button)(({ theme }) => ({
  alignSelf: "flex-start",
  marginTop: theme.spacing(1),
}))

export function MetadataForm() {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const { t } = useLingui()
  const { bookId, control, inspection, isUploading } = useBookOptimize()
  const isApplyingLocally = useIsApplyingLocally(bookId)
  const isApplying = isApplyingLocally || isUploading
  const isStorable = hasWritableMetadataTarget(inspection)
  const isDisabled = isApplying || !isStorable
  const { fields, append, remove } = useFieldArray({
    control,
    name: "identifiers",
  })

  return (
    <FormControl component="fieldset" disabled={isDisabled}>
      <FormLabel component="legend">
        <Trans>Identifiers (e.g. ISBN, Google Books id)</Trans>
      </FormLabel>
      <IdentifiersFormHelperText>
        {isStorable
          ? t`Pick a known scheme or name your own. Saving makes the book carry exactly these identifiers.`
          : t`This book has nowhere to store identifiers, so they cannot be edited.`}
      </IdentifiersFormHelperText>
      <Stack spacing={2}>
        {fields.map(function renderIdentifier(field, index) {
          return (
            <IdentifierField
              key={field.id}
              control={control}
              index={index}
              unique={field.unique}
              disabled={isDisabled}
              isStorable={isStorable}
              onRemove={function removeIdentifier() {
                remove(index)
              }}
            />
          )
        })}
      </Stack>
      <AddIdentifierButton
        startIcon={<Add />}
        disabled={isDisabled}
        onClick={function appendIdentifier() {
          append({
            scheme: DEFAULT_IDENTIFIER_SCHEME,
            value: "",
            unique: false,
          })
        }}
      >
        <Trans>Add identifier</Trans>
      </AddIdentifierButton>
    </FormControl>
  )
}
