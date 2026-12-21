import type { MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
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
  { label: MessageDescriptor; helperText: MessageDescriptor }
> = {
  default: {
    label: msg({ message: "Default", context: "role of a folder" }),
    helperText: msg`A shelf, unless a folder above it is a shelf`,
  },
  shelf: {
    label: msg({ message: "Shelf", context: "role of a folder" }),
    helperText: msg`A shelf, even when a folder above it is a shelf`,
  },
  "not-shelf": {
    label: msg({ message: "Not a shelf", context: "role of a folder" }),
    helperText: msg`The folders under it are shelves by default`,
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

const SET_IN_NAME = msg`Set in the name`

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
  const { i18n } = useLingui()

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
        {isSetInName ? i18n._(SET_IN_NAME) : helperText}
      </SwitchHelperText>
    </Stack>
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
  const { t, i18n } = useLingui()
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
      <DialogTitle>
        <Trans>Directives of {itemName}</Trans>
      </DialogTitle>
      <DialogContent>
        <FieldsStack>
          {isFolder ? (
            <TextField
              select
              label={t({ message: "Shelf", context: "role of a folder" })}
              size="small"
              disabled={isShelfChoiceSetInName}
              value={shelfChoice}
              helperText={
                isShelfChoiceSetInName
                  ? i18n._(SET_IN_NAME)
                  : i18n._(SHELF_CHOICES[shelfChoice].helperText)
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
                  {i18n._(label)}
                </MenuItem>
              ))}
            </TextField>
          ) : null}
          <SwitchField
            label={t({
              message: "Ignore",
              context: "directive of a folder or file",
            })}
            helperText={
              isFolder
                ? t`The sync skips the folder and everything under it`
                : t`The sync skips the file`
            }
            isChecked={values.isIgnored}
            isSetInName={nameValues.isIgnored}
            onChange={function setIgnored(isIgnored) {
              setValue({ isIgnored })
            }}
          />
        </FieldsStack>
      </DialogContent>
      <DialogActions>
        <CancelButton onClick={onClose} />
        <Button
          onClick={function applyDirectives() {
            onApply(directiveParser.toDirectives(values))
          }}
        >
          <Trans>Apply</Trans>
        </Button>
      </DialogActions>
    </Dialog>
  )
}
