import type { MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { ReadingStateState } from "@oboku/shared"
import { useCallback } from "react"
import { libraryStateSignal } from "./books/states"

export const useToggleTag = () => {
  return useCallback(async (tagId: string) => {
    const library = libraryStateSignal.getValue()
    const tagExist = library.tags.find((id) => tagId === id)
    if (tagExist) {
      libraryStateSignal.update((old) => ({
        ...old,
        tags: old.tags.filter((id) => id !== tagId),
      }))
    } else {
      libraryStateSignal.update((old) => ({
        ...old,
        tags: [...old.tags, tagId],
      }))
    }
  }, [])
}

export const readingStateLabels: Record<ReadingStateState, MessageDescriptor> =
  {
    [ReadingStateState.Finished]: msg`Finished`,
    [ReadingStateState.NotStarted]: msg`Not started`,
    [ReadingStateState.Reading]: msg({
      message: "Reading",
      context: "reading state",
    }),
  }
