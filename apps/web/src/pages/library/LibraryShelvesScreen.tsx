import { useMemo, useCallback, memo } from "react"
import { Box, Button, Stack } from "@mui/material"
import { CollectionList } from "../../shelves/lists/ShelfList"
import { useSignalValue } from "reactjrx"
import { useLibraryShelves } from "../../library/shelves/useLibraryShelves"
import { Toolbar } from "../../library/shelves/Toolbar"
import { libraryShelvesFiltersSignal } from "../../library/shelves/filters/states"
import { openAddCollectionDialog } from "../../library/shelves/AddShelfDialog"

export const LibraryCollectionScreen = memo(function LibraryCollectionScreen() {
  const { viewMode } = useSignalValue(
    libraryShelvesFiltersSignal,
    ({ viewMode }) => ({ viewMode }),
  )
  const { data: collections } = useLibraryShelves()

  const listHeader = useMemo(
    () => (
      <Box
        sx={{
          p: 2,
          pt: 1,
        }}
      >
        <Button fullWidth variant="outlined" onClick={openAddCollectionDialog}>
          Create a new collection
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
      {!!collections && (
        <CollectionList
          style={{
            flex: 1,
          }}
          data={collections}
          renderHeader={listRenderHeader}
          viewMode={viewMode}
          restoreScrollId="LibraryCollectionScreen"
        />
      )}
    </Stack>
  )
})
