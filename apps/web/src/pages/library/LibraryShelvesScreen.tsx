import { Trans } from "@lingui/react/macro"
import { useMemo, useCallback, memo } from "react"
import { Box, Button, Stack } from "@mui/material"
import { ShelfList } from "../../shelves/lists/ShelfList"
import { useSignalValue } from "reactjrx"
import { useLibraryShelves } from "../../library/shelves/useLibraryShelves"
import { Toolbar } from "../../library/shelves/Toolbar"
import { libraryShelvesFiltersSignal } from "../../library/shelves/filters/states"
import { openAddShelfDialog } from "../../shelves/AddShelfDialog"

export const LibraryShelvesScreen = memo(function LibraryShelvesScreen() {
  const { viewMode } = useSignalValue(
    libraryShelvesFiltersSignal,
    ({ viewMode }) => ({ viewMode }),
  )
  const { data: shelves } = useLibraryShelves()

  const listHeader = useMemo(
    () => (
      <Box
        sx={{
          p: 2,
          pt: 1,
        }}
      >
        <Button fullWidth variant="outlined" onClick={openAddShelfDialog}>
          <Trans>Create a new shelf</Trans>
        </Button>
      </Box>
    ),
    [],
  )

  const listRenderHeader = useCallback(() => listHeader, [listHeader])

  return (
    <Stack
      sx={{
        flex: 1,
        overflow: "hidden",
      }}
    >
      <Toolbar
        viewMode={viewMode}
        onViewModeChange={(viewMode) => {
          libraryShelvesFiltersSignal.update((state) => ({
            ...state,
            viewMode,
          }))
        }}
      />
      {!!shelves && (
        <ShelfList
          style={{
            flex: 1,
          }}
          data={shelves}
          renderHeader={listRenderHeader}
          viewMode={viewMode}
          restoreScrollId="LibraryShelvesScreen"
        />
      )}
    </Stack>
  )
})
