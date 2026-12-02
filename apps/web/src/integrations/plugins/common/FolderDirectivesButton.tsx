import {
  CheckBoxOutlineBlankRounded,
  CheckBoxRounded,
  TuneRounded,
} from "@mui/icons-material"
import {
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  styled,
  Tooltip,
} from "@mui/material"
import { type SyntheticEvent, useState } from "react"

const DirectivesIconButton = styled(IconButton)(
  function styleDirectivesIconButton({ theme }) {
    return { marginLeft: theme.spacing(0.5) }
  },
)

function stopAtMenu(event: SyntheticEvent) {
  event.stopPropagation()
}

/** The button and the menu that set the directives of a folder in a tree view. */
export function FolderDirectivesButton({
  folderName,
  isNotACollection,
  isNotACollectionInName,
  onToggleNotACollection,
}: {
  folderName: string
  isNotACollection: boolean
  isNotACollectionInName: boolean
  onToggleNotACollection: () => void
}) {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | undefined>(undefined)

  return (
    <>
      <Tooltip title="Directives">
        <DirectivesIconButton
          size="small"
          aria-label={`Directives of ${folderName}`}
          onClick={function openMenu(event) {
            event.stopPropagation()
            setAnchorEl(event.currentTarget)
          }}
          onKeyDown={function keepActivationKeysOnButton(event) {
            // The tree item would take Enter to open the folder and Space to
            // tick it, and cancel the click of the button. The other keys
            // still move through the tree.
            const isActivationKey = event.key === "Enter" || event.key === " "

            if (isActivationKey) event.stopPropagation()
          }}
        >
          <TuneRounded fontSize="small" />
        </DirectivesIconButton>
      </Tooltip>
      {/* React events bubble through the menu's portal to the tree item,
          which would open the folder or move the focus of the tree. */}
      <Menu
        anchorEl={anchorEl}
        open={!!anchorEl}
        onClose={function closeMenu() {
          setAnchorEl(undefined)
        }}
        onClick={stopAtMenu}
        onKeyDown={stopAtMenu}
      >
        <MenuItem
          role="menuitemcheckbox"
          aria-checked={isNotACollection}
          disabled={isNotACollectionInName}
          onClick={function toggleNotACollection() {
            onToggleNotACollection()
            setAnchorEl(undefined)
          }}
        >
          <ListItemIcon>
            {isNotACollection ? (
              <CheckBoxRounded fontSize="small" />
            ) : (
              <CheckBoxOutlineBlankRounded fontSize="small" />
            )}
          </ListItemIcon>
          <ListItemText
            primary="Not a collection"
            secondary="The folders inside it can become collections"
          />
        </MenuItem>
      </Menu>
    </>
  )
}
