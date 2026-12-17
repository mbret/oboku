import { Button, Stack, styled } from "@mui/material"
import { Trans, useLingui } from "@lingui/react/macro"
import type { BookMetadata, UserMetadata } from "@oboku/shared"
import { useForm } from "react-hook-form"
import type { DeepReadonlyObject } from "rxdb"
import { ControlledTextField } from "../../../common/forms/ControlledTextField"
import { PageSection } from "../../../common/PageSection"
import { notify } from "../../../notifications/toasts"
import { useIncrementalBookModify } from "../../useIncrementalBookModify"

type Props = {
  bookId: string
  metadata: DeepReadonlyObject<UserMetadata> | undefined
}

type FormValues = {
  isbn: string
}

const upsertUserMetadata = (
  metadata: BookMetadata[] | undefined,
  patch: Partial<Omit<UserMetadata, "type">>,
): BookMetadata[] => {
  const list = metadata ?? []
  const existing = list.find(
    (item): item is UserMetadata => item.type === "user",
  )
  const others = list.filter((item) => item.type !== "user")
  const next: UserMetadata = { ...existing, ...patch, type: "user" }

  return [...others, next]
}

const FORM_ID = "user-metadata-form"

/**
 * Pushes the save action to the bottom of the surrounding flex column
 * via `mt: auto`. The button itself is `fullWidth`, which gives the
 * right look on mobile where the container spans the screen.
 */
const SaveActionStack = styled(Stack)(({ theme }) => ({
  marginTop: "auto",
  padding: theme.spacing(1.5, 2),
}))

/**
 * User provider detail. Currently exposes ISBN as the only editable field
 * (additional editable fields can be added here as new rows). Edits are
 * staged in a form so the user must explicitly hit "Save" — `isDirty`
 * gates the button so unchanged values can't be submitted.
 */
export const UserProviderContent = ({ bookId, metadata }: Props) => {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const { t } = useLingui()
  const { mutate: modifyBook, isPending } = useIncrementalBookModify()

  const {
    control,
    handleSubmit,
    reset,
    formState: { isDirty, isValid },
  } = useForm<FormValues>({
    mode: "onChange",
    defaultValues: { isbn: "" },
    /**
     * `values` keeps the form in sync with the source of truth: when a
     * remote edit (or another tab) updates `metadata.isbn`, react-hook-form
     * resets the field — but only while the form is pristine, so an
     * in-flight edit isn't clobbered.
     */
    values: { isbn: metadata?.isbn ?? "" },
  })

  const onSubmit = handleSubmit((values) => {
    const trimmed = values.isbn.trim()

    modifyBook(
      {
        doc: bookId,
        mutationFn: (old) => ({
          ...old,
          metadata: upsertUserMetadata(old.metadata, {
            isbn: trimmed === "" ? undefined : trimmed,
          }),
        }),
      },
      {
        onSuccess: () => {
          notify("actionSuccess")
          reset({ isbn: trimmed })
        },
      },
    )
  })

  return (
    <Stack
      component="form"
      id={FORM_ID}
      onSubmit={onSubmit}
      noValidate
      sx={{ flex: 1, minHeight: 0 }}
    >
      <PageSection title={t`Fields`} variant="stack">
        <ControlledTextField
          control={control}
          name="isbn"
          label={t`ISBN`}
          size="small"
          fullWidth
          disabled={isPending}
        />
      </PageSection>
      <SaveActionStack>
        <Button
          type="submit"
          variant="contained"
          fullWidth
          disabled={!isDirty || !isValid || isPending}
        >
          <Trans>Save</Trans>
        </Button>
      </SaveActionStack>
    </Stack>
  )
}
