import { memo, useMemo } from "react"
import { ShelfList as ShelfListComponent } from "../shelves/lists/ShelfList"

export const ShelfList = memo(function ShelfList({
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
    <ShelfListComponent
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
