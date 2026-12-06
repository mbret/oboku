import { sortByTitleComparator } from "@oboku/shared"
import { getShelfComputedMetadata } from "../shelves/getShelfComputedMetadata"
import { useMemo } from "react"
import { useSignalValue } from "reactjrx"
import { searchListActionsToolbarSignal } from "./list/states"
import { useShelves } from "../shelves/useShelves"

export const REGEXP_SPECIAL_CHAR = /[!#$%^&*)(+=.<>{}[\]:;'"|~`_-]/g

export const useShelvesForSearch = (search: string) => {
  const { notInterestedContents } = useSignalValue(
    searchListActionsToolbarSignal,
  )
  const { data } = useShelves({
    isNotInterested: notInterestedContents,
  })

  const filteredList = useMemo(
    () =>
      data
        ?.filter((item) => {
          const name = getShelfComputedMetadata(item).title ?? ""

          const searchRegexWithoutSpecialCharacters = search.replace(
            REGEXP_SPECIAL_CHAR,
            `\\$&`,
          )

          const searchRegex = new RegExp(
            searchRegexWithoutSpecialCharacters,
            "i",
          )

          const indexOfFirstMatch = name?.search(searchRegex) || 0
          return indexOfFirstMatch >= 0
        })
        .sort((a, b) =>
          sortByTitleComparator(
            getShelfComputedMetadata(a).title || "",
            getShelfComputedMetadata(b).title || "",
          ),
        )
        .map((item) => item._id),
    [data, search],
  )

  return { data: filteredList }
}
