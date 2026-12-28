import { Trans } from "@lingui/react/macro"
import { Alert, Typography } from "@mui/material"
import type { BookDocType, LinkDocType } from "@oboku/shared"
import type { DeepReadonlyObject } from "rxdb"
import { BookOptimizeProvider } from "./BookOptimizeProvider"
import { BookOptimizeTabs } from "./BookOptimizeTabs"
import { MetadataTab } from "./MetadataTab"
import { ContentTab } from "./ContentTab"
import { OptimizePageContainer } from "./OptimizePageContainer"
import { BookOptimizeActionBar } from "./actions/BookOptimizeActionBar"
import { BOOK_OPTIMIZE_TABS } from "./tabs"
import { useBookOptimizeTab } from "./useBookOptimizeTab"
import { useFileInspection } from "./useFileInspection"

type Props = {
  book: DeepReadonlyObject<BookDocType>
  link: DeepReadonlyObject<LinkDocType>
  canUploadToSource: boolean
}

export function OptimizeStep({ book, link, canUploadToSource }: Props) {
  const { data: inspection, isError } = useFileInspection(book._id)
  const { tab } = useBookOptimizeTab()

  if (isError || !inspection) {
    return (
      <OptimizePageContainer>
        {isError ? (
          <Alert severity="error">
            <Trans>
              This book file could not be read. It may be corrupted or in an
              unsupported format.
            </Trans>
          </Alert>
        ) : (
          <Typography variant="body2" color="text.secondary">
            <Trans>Inspecting the book…</Trans>
          </Typography>
        )}
      </OptimizePageContainer>
    )
  }

  return (
    <BookOptimizeProvider
      key={book._id}
      book={book}
      link={link}
      canUploadToSource={canUploadToSource}
      inspection={inspection}
    >
      <BookOptimizeTabs />
      <OptimizePageContainer>
        <MetadataTab hidden={tab !== BOOK_OPTIMIZE_TABS.METADATA} />

        <ContentTab hidden={tab !== BOOK_OPTIMIZE_TABS.CONTENT} />

        <BookOptimizeActionBar />
      </OptimizePageContainer>
    </BookOptimizeProvider>
  )
}
