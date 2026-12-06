import { useCallback, memo, type ComponentProps } from "react"
import { SelectableShelfListItem } from "./SelectableShelfListItem"
import { VirtuosoList } from "../../common/lists/VirtuosoList"

export const SelectableShelfList = memo(function SelectableShelfList({
  data,
  onItemClick,
  selected,
  ...rest
}: {
  selected: Record<string, boolean>
  onItemClick: (id: { id: string; selected: boolean }) => void
} & ComponentProps<typeof VirtuosoList>) {
  const rowRenderer = useCallback(
    (_: number, item: string) => (
      <SelectableShelfListItem
        id={item}
        selected={!!selected[item]}
        onItemClick={() =>
          onItemClick({ id: item, selected: !!selected[item] })
        }
      />
    ),
    [onItemClick, selected],
  )

  return (
    <VirtuosoList
      data={data}
      rowRenderer={rowRenderer}
      itemsPerRow={1}
      {...rest}
    />
  )
})
