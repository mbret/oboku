import { memo, useMemo } from "react"
import { CollectionList as CollectionListComponent } from "../shelves/lists/ShelfList"

export const CollectionList = memo(function CollectionList({
  data,
}: {
  data: string[] | undefined
}) {
  const listStyle = useMemo(
    () => ({
      height: 320,
    }),
    [],
  )

  return (
    <CollectionListComponent
      data={data}
      viewMode="horizontal"
      style={listStyle}
      slotProps={{
        listItem: {
          showType: false,
        },
      }}
    />
  )
})
