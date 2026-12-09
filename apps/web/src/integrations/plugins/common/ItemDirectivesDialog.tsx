import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  FormHelperText,
  MenuItem,
  Stack,
  styled,
  Switch,
  TextField,
} from "@mui/material"
import { directives as directiveParser } from "@oboku/shared"
import { type SyntheticEvent, useState } from "react"
import { CancelButton } from "../../../common/forms/CancelButton"

const FieldsStack = styled(Stack)(function styleFieldsStack({ theme }) {
  return { gap: theme.spacing(2), paddingTop: theme.spacing(1) }
})

const SwitchHelperText = styled(FormHelperText)(function styleSwitchHelperText({
  theme,
}) {
  return { marginLeft: theme.spacing(6), marginTop: 0 }
})

type DirectiveValues = directiveParser.DirectiveValues

type ShelfChoice = "default" | "shelf" | "not-shelf"

const SHELF_CHOICES: Record<
  ShelfChoice,
  { label: string; helperText: string }
> = {
  default: {
    label: "Default",
    helperText: "A shelf, unless a folder above it is a shelf",
  },
  shelf: {
    label: "Shelf",
    helperText: "A shelf, even when a folder above it is a shelf",
  },
  "not-shelf": {
    label: "Not a shelf",
    helperText: "The folders under it are shelves by default",
  },
}

const isShelfChoice = (value: string): value is ShelfChoice =>
  value in SHELF_CHOICES

const toShelfChoice = ({
  isShelf,
  isNotAShelf,
}: Pick<DirectiveValues, "isShelf" | "isNotAShelf">): ShelfChoice => {
  if (isNotAShelf) return "not-shelf"

  return isShelf ? "shelf" : "default"
}

const SHELF_METADATA_PROVIDERS = [
  "biblioreads",
  "comicvine",
  "mangaupdates",
  "mangadex",
]

const ANY_METADATA_PROVIDER = "any"

const SET_IN_NAME = "Set in the name"

const toTags = (text: string) =>
  text
    .split(",")
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0)

function stopAtDialog(event: SyntheticEvent) {
  event.stopPropagation()
}

function SwitchField({
  label,
  helperText,
  isChecked,
  isSetInName,
  onChange,
}: {
  label: string
  helperText: string
  isChecked: boolean
  isSetInName: boolean
  onChange: (isChecked: boolean) => void
}) {
  return (
    <Stack>
      <FormControlLabel
        label={label}
        disabled={isSetInName}
        control={
          <Switch
            checked={isChecked || isSetInName}
            onChange={function setChecked(_event, isChecked) {
              onChange(isChecked)
            }}
          />
        }
      />
      <SwitchHelperText>
        {isSetInName ? SET_IN_NAME : helperText}
      </SwitchHelperText>
    </Stack>
  )
}

function TextDirectiveField({
  label,
  helperText,
  value,
  nameValue,
  onChange,
}: {
  label: string
  helperText?: string
  value: string | undefined
  /** The value that the name of the item sets, which wins. */
  nameValue: string | undefined
  onChange: (value: string) => void
}) {
  const isSetInName = nameValue !== undefined

  return (
    <TextField
      label={label}
      size="small"
      disabled={isSetInName}
      value={nameValue ?? value ?? ""}
      helperText={isSetInName ? SET_IN_NAME : helperText}
      onChange={function setValue(event) {
        onChange(event.target.value)
      }}
    />
  )
}

/**
 * Edits the directives that a library sync stores for a folder or a file.
 * A directive that the name of the item already sets is locked.
 */
export function ItemDirectivesDialog({
  itemName,
  itemType,
  storedDirectives,
  onClose,
  onApply,
}: {
  itemName: string
  itemType: "file" | "folder"
  storedDirectives: ReadonlyArray<string>
  onClose: () => void
  onApply: (directives: string[]) => void
}) {
  const [values, setValues] = useState(() =>
    directiveParser.extractDirectives(storedDirectives),
  )
  const [tagsText, setTagsText] = useState(() => values.tags.join(", "))
  const nameValues = directiveParser.extractDirectivesFromName(itemName)
  const isShelfChoiceSetInName = nameValues.isShelf || nameValues.isNotAShelf
  const shelfChoice = toShelfChoice(
    isShelfChoiceSetInName ? nameValues : values,
  )
  const hasTagsInName = nameValues.tags.length > 0
  const isFolder = itemType === "folder"

  const setValue = (changes: Partial<DirectiveValues>) => {
    setValues({ ...values, ...changes })
  }

  return (
    // React events bubble through the dialog's portal to the tree item, which
    // would open the folder or move the focus of the tree.
    <Dialog
      open
      fullWidth
      maxWidth="xs"
      onClose={onClose}
      onClick={stopAtDialog}
      onKeyDown={stopAtDialog}
    >
      <DialogTitle>Directives of {itemName}</DialogTitle>
      <DialogContent>
        <FieldsStack>
          {isFolder ? (
            <TextField
              select
              label="Shelf"
              size="small"
              disabled={isShelfChoiceSetInName}
              value={shelfChoice}
              helperText={
                isShelfChoiceSetInName
                  ? SET_IN_NAME
                  : SHELF_CHOICES[shelfChoice].helperText
              }
              onChange={function setShelfChoice(event) {
                const choice = event.target.value

                if (!isShelfChoice(choice)) return

                setValue({
                  isShelf: choice === "shelf",
                  isNotAShelf: choice === "not-shelf",
                })
              }}
            >
              {Object.entries(SHELF_CHOICES).map(([choice, { label }]) => (
                <MenuItem key={choice} value={choice}>
                  {label}
                </MenuItem>
              ))}
            </TextField>
          ) : null}
          <SwitchField
            label="Ignore"
            helperText={
              isFolder
                ? "The sync skips the folder and everything under it"
                : "The sync skips the file"
            }
            isChecked={values.isIgnored}
            isSetInName={nameValues.isIgnored}
            onChange={function setIgnored(isIgnored) {
              setValue({ isIgnored })
            }}
          />
          <TextField
            label="Tags"
            size="small"
            value={tagsText}
            helperText={[
              isFolder
                ? "Separated by commas. Every book under the folder gets them."
                : "Separated by commas",
              ...(hasTagsInName
                ? [`The name adds: ${nameValues.tags.join(", ")}`]
                : []),
            ].join(" ")}
            onChange={function setTags(event) {
              setTagsText(event.target.value)
            }}
          />
          {isFolder ? (
            <>
              <SwitchField
                label="Series"
                helperText="The shelf is a series, and oboku looks for its metadata"
                isChecked={values.series ?? false}
                isSetInName={nameValues.series ?? false}
                onChange={function setSeries(series) {
                  setValue({ series })
                }}
              />
              <TextDirectiveField
                label="Title for metadata"
                helperText="Used in place of the folder's name to find the metadata of the series"
                value={values.metadataTitle}
                nameValue={nameValues.metadataTitle}
                onChange={function setMetadataTitle(metadataTitle) {
                  setValue({ metadataTitle })
                }}
              />
              <TextDirectiveField
                label="Year"
                helperText="The year the series started"
                value={values.year}
                nameValue={nameValues.year}
                onChange={function setYear(year) {
                  setValue({ year })
                }}
              />
              <TextField
                select
                label="Metadata provider"
                size="small"
                disabled={nameValues.metadataProviderOnly !== undefined}
                value={
                  nameValues.metadataProviderOnly ??
                  values.metadataProviderOnly ??
                  ANY_METADATA_PROVIDER
                }
                helperText={
                  nameValues.metadataProviderOnly !== undefined
                    ? SET_IN_NAME
                    : "The only provider oboku asks for the metadata of the series"
                }
                onChange={function setMetadataProviderOnly(event) {
                  const provider = event.target.value

                  setValue({
                    metadataProviderOnly:
                      provider === ANY_METADATA_PROVIDER ? undefined : provider,
                  })
                }}
              >
                <MenuItem value={ANY_METADATA_PROVIDER}>Any</MenuItem>
                {SHELF_METADATA_PROVIDERS.map((provider) => (
                  <MenuItem key={provider} value={provider}>
                    {provider}
                  </MenuItem>
                ))}
              </TextField>
            </>
          ) : (
            <>
              <TextDirectiveField
                label="ISBN"
                helperText="oboku looks the book up by this ISBN"
                value={values.isbn}
                nameValue={nameValues.isbn}
                onChange={function setIsbn(isbn) {
                  setValue({ isbn })
                }}
              />
              <TextDirectiveField
                label="Google Books volume id"
                helperText="oboku looks the book up in Google Books by this id"
                value={values.googleVolumeId}
                nameValue={nameValues.googleVolumeId}
                onChange={function setGoogleVolumeId(googleVolumeId) {
                  setValue({ googleVolumeId })
                }}
              />
              <SwitchField
                label="Ignore the file's metadata"
                helperText="oboku reads no metadata and no cover from the file"
                isChecked={values.ignoreMetadataFile}
                isSetInName={nameValues.ignoreMetadataFile}
                onChange={function setIgnoreMetadataFile(ignoreMetadataFile) {
                  setValue({ ignoreMetadataFile })
                }}
              />
              <SwitchField
                label="Ignore external metadata"
                helperText="oboku asks no service such as Google Books"
                isChecked={values.ignoreMetadataProviders}
                isSetInName={nameValues.ignoreMetadataProviders}
                onChange={function setIgnoreMetadataProviders(
                  ignoreMetadataProviders,
                ) {
                  setValue({ ignoreMetadataProviders })
                }}
              />
            </>
          )}
        </FieldsStack>
      </DialogContent>
      <DialogActions>
        <CancelButton onClick={onClose} />
        <Button
          onClick={function applyDirectives() {
            onApply(
              directiveParser.toDirectives({
                ...values,
                tags: toTags(tagsText),
              }),
            )
          }}
        >
          Apply
        </Button>
      </DialogActions>
    </Dialog>
  )
}
