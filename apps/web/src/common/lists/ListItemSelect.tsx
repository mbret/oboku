import {
  ListItem,
  ListItemButton,
  ListItemText,
  type ListItemTextProps,
} from "@mui/material"
import { useState } from "react"
import type { MessageDescriptor } from "@lingui/core"
import { useLingui } from "@lingui/react/macro"
import { MultipleChoiceDrawer } from "../MultipleChoiceDrawer"

/**
 * A list item that opens a bottom drawer to pick one value among `choices`,
 * displaying the selected choice's label as its secondary text.
 *
 * The select counterpart of `ListItemSwitch`.
 */
export const ListItemSelect = <Value extends string>({
  primary,
  value,
  choices,
  onChange,
}: {
  value: Value
  choices: {
    value: Value
    /** A message to translate, or a text to show as it is. */
    label: MessageDescriptor | string
  }[]
  onChange: (value: Value) => void
} & Pick<ListItemTextProps, "primary">) => {
  const { i18n } = useLingui()
  const [isDrawerOpened, setIsDrawerOpened] = useState(false)
  const translatedChoices = choices.map((choice) => ({
    value: choice.value,
    label:
      typeof choice.label === "string" ? choice.label : i18n._(choice.label),
  }))
  const selectedLabel = translatedChoices.find(
    (choice) => choice.value === value,
  )?.label

  return (
    <>
      <ListItem disablePadding>
        <ListItemButton onClick={() => setIsDrawerOpened(true)}>
          <ListItemText primary={primary} secondary={selectedLabel} />
        </ListItemButton>
      </ListItem>
      <MultipleChoiceDrawer
        open={isDrawerOpened}
        onClose={() => setIsDrawerOpened(false)}
        anchor="bottom"
        selected={value}
        choices={translatedChoices}
        onChoiceSelect={(value) => {
          onChange(value)
          setIsDrawerOpened(false)
        }}
      />
    </>
  )
}
