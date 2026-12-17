import { generatePath, useNavigate } from "react-router"
import { useLingui } from "@lingui/react/macro"
import { getShelfComputedMetadata } from "../../shelves/getShelfComputedMetadata"
import { useShelves } from "../../shelves/useShelves"
import { useBook } from "../states"
import { MetadataItemList } from "./MetadataItemList"
import { ROUTES } from "../../navigation/routes"

export const ShelvesPane = ({ bookId }: { bookId?: string }) => {
  const { t } = useLingui()
  const { data: book } = useBook({ id: bookId })
  const navigate = useNavigate()
  const { data: shelves } = useShelves({
    ids: book?.collections ?? [],
  })

  return (
    <MetadataItemList
      label={t`Shelves`}
      values={shelves?.map((item) => ({
        label: getShelfComputedMetadata(item).title,
        to: generatePath(ROUTES.SHELF_DETAILS, { id: item._id }),
      }))}
      emptyLabel={t({ message: "None yet", context: "shelves of a book" })}
      onEditClick={() => {
        if (book?._id) {
          navigate(generatePath(ROUTES.BOOK_SHELVES, { id: book._id }))
        }
      }}
    />
  )
}
