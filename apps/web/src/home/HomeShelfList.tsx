import { memo, useMemo } from "react"
import { ShelfList } from "../shelves/lists/ShelfList"

export const HomeShelfList = memo(function HomeShelfList({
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
    <ShelfList
      data={data}
      viewMode="horizontal"
      style={listStyle}
      slotProps={{
        listItem: {
          showSeriesChip: false,
        },
      }}
    />
  )
})
