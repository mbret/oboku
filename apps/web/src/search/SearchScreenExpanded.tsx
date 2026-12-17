import { useLingui } from "@lingui/react/macro"
import { type PathParam, useParams } from "react-router"
import { BookList } from "../books/lists"
import { ShelfList } from "../shelves/lists/ShelfList"
import { TopBarNavigation } from "../navigation/TopBarNavigation"
import type { ROUTES } from "../navigation/routes"
import { useShelvesForSearch } from "./useShelvesForSearch"
import { useBooksForSearch } from "./useBooksForSearch"
import { ListActionsToolbar } from "./list/ListActionsToolbar"
import { truncate } from "@oboku/shared"

export const SearchScreenExpanded = () => {
  const { t } = useLingui()
  const { type, search } = useParams<PathParam<typeof ROUTES.SEARCH_RESULTS>>()
  const { data: shelves = [] } = useShelvesForSearch(search ?? "")
  const { data: books = [] } = useBooksForSearch(search ?? "")
  const truncatedSearch = truncate(search, { length: 6 })

  return (
    <>
      <TopBarNavigation
        showBack
        goBackFallback=".."
        title={
          type === "shelf"
            ? t`Shelf results for "${truncatedSearch}"`
            : t`Book results for "${truncatedSearch}"`
        }
      />
      <ListActionsToolbar />
      {type === "book" && (
        <BookList data={books} viewMode="list" style={{ height: "100%" }} />
      )}
      {type === "shelf" && (
        <ShelfList data={shelves} viewMode="list" style={{ height: "100%" }} />
      )}
    </>
  )
}
