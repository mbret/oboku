import { type PathParam, useParams } from "react-router"
import { BookList } from "../books/lists"
import { ShelfList } from "../shelves/lists/ShelfList"
import { TopBarNavigation } from "../navigation/TopBarNavigation"
import type { ROUTES } from "../navigation/routes"
import { useShelvesForSearch } from "./useShelvesForSearch"
import { useBooksForSearch } from "./useBooksForSearch"
import { ListActionsToolbar } from "./list/ListActionsToolbar"
import { truncate } from "@oboku/shared"

const getTitle = (type?: string) => {
  switch (type) {
    case "collection":
      return "Collection"
    default:
      return "Book"
  }
}

export const SearchScreenExpanded = () => {
  const { type, search } = useParams<PathParam<typeof ROUTES.SEARCH_RESULTS>>()
  const { data: shelves = [] } = useShelvesForSearch(search ?? "")
  const { data: books = [] } = useBooksForSearch(search ?? "")

  return (
    <>
      <TopBarNavigation
        showBack
        goBackDefaultTo=".."
        title={`${getTitle(type)} results for "${truncate(search, {
          length: 6,
        })}"`}
      />
      <ListActionsToolbar />
      {type === "book" && (
        <BookList data={books} viewMode="list" style={{ height: "100%" }} />
      )}
      {type === "collection" && (
        <ShelfList data={shelves} viewMode="list" style={{ height: "100%" }} />
      )}
    </>
  )
}
