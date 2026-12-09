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

const SET_IN_NAME = "Set in the name"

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
  const nameValues = directiveParser.extractDirectivesFromName(itemName)
  const isShelfChoiceSetInName = nameValues.isShelf || nameValues.isNotAShelf
  const shelfChoice = toShelfChoice(
    isShelfChoiceSetInName ? nameValues : values,
  )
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
          {isFolder ? (
            <TextDirectiveField
              label="Title for metadata"
              helperText="Used in place of the folder's name to find the metadata of the series"
              value={values.metadataTitle}
              nameValue={nameValues.metadataTitle}
              onChange={function setMetadataTitle(metadataTitle) {
                setValue({ metadataTitle })
              }}
            />
          ) : null}
        </FieldsStack>
      </DialogContent>
      <DialogActions>
        <CancelButton onClick={onClose} />
        <Button
          onClick={function applyDirectives() {
            onApply(directiveParser.toDirectives(values))
          }}
        >
          Apply
        </Button>
      </DialogActions>
    </Dialog>
  )
}
