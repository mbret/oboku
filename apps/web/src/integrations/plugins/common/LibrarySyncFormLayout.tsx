import type { FormEventHandler, ReactNode } from "react"
import {
  Controller,
  type Control,
  type FieldPath,
  type FieldValues,
} from "react-hook-form"
import { Button, Stack, styled } from "@mui/material"
import type { MetadataFileDownloadOverride, ShelfFolders } from "@oboku/shared"
import { ControlledTextField } from "../../../common/forms/ControlledTextField"
import { ControlledSelect } from "../../../common/forms/ControlledSelect"
import { PageSection } from "../../../common/PageSection"
import { useTags } from "../../../tags/helpers"
import { LibrarySyncMetadataPolicyPane } from "../../../librarySyncs/metadata/LibrarySyncMetadataPolicyPane"

const SubmitButtonStack = styled(Stack)(function styleSubmitButtonStack({
  theme,
}) {
  return {
    padding: theme.spacing(0, 2),
  }
})

type LibrarySyncFormBase = {
  name: string
  tags: string[]
  metadataFileDownloadEnabled: MetadataFileDownloadOverride
  shelfFolders: ShelfFolders
}

const shelfFoldersOptions: {
  label: string
  value: ShelfFolders
  id: ShelfFolders
}[] = [
  { label: "Every folder", value: "every-folder", id: "every-folder" },
  { label: "Top folders only", value: "top-folders", id: "top-folders" },
]

/**
 * Shared form shell for all library sync create / edit forms.
 *
 * Renders the `<form>` element, the common name + tags + shelves + metadata
 * policy fields, plugin-specific children, and the submit button. Each plugin
 * only provides its own fields as children. Sits in a `PageContainer` with
 * `disableGutters`, like the `PageSection`s it is made of.
 *
 * The `as FieldPath<T>` casts below are required because TypeScript cannot
 * resolve concrete paths from a generic type parameter, even though the
 * `LibrarySyncFormBase` constraint guarantees those fields exist on `T`.
 */
export function LibrarySyncFormLayout<
  T extends FieldValues & LibrarySyncFormBase,
>({
  control,
  onSubmit,
  submitLabel,
  children,
}: {
  control: Control<T>
  onSubmit: FormEventHandler<HTMLFormElement>
  submitLabel: string
  children?: ReactNode
}) {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const { data: tags } = useTags()

  return (
    <form onSubmit={onSubmit}>
      <PageSection variant="stack">
        <ControlledTextField
          name={"name" as FieldPath<T>}
          label="Name"
          control={control}
          rules={{ required: false }}
          fullWidth
        />
        <ControlledSelect
          name={"tags" as FieldPath<T>}
          label="Tags"
          control={control}
          fullWidth
          multiple
          options={
            tags?.map((tag) => ({
              label: tag.name ?? "",
              value: tag._id ?? "",
              id: tag._id ?? "",
            })) ?? []
          }
          helperText="Applied to every book this sync adds"
        />
        <ControlledSelect
          name={"shelfFolders" as FieldPath<T>}
          label="Shelves"
          control={control}
          fullWidth
          options={shelfFoldersOptions}
          helperText="The folders that become shelves"
        />
      </PageSection>
      <Controller
        control={control}
        name={"metadataFileDownloadEnabled" as FieldPath<T>}
        render={({ field }) => (
          <LibrarySyncMetadataPolicyPane
            // The cast is needed because the generic FieldPath<T> erases the
            // concrete value type even though LibrarySyncFormBase guarantees it
            // is a MetadataFileDownloadOverride.
            fileDownloadOverride={field.value as MetadataFileDownloadOverride}
            onFileDownloadChange={field.onChange}
          />
        )}
      />
      {!!children && <PageSection variant="stack">{children}</PageSection>}
      <SubmitButtonStack>
        <Button variant="contained" type="submit">
          {submitLabel}
        </Button>
      </SubmitButtonStack>
    </form>
  )
}
