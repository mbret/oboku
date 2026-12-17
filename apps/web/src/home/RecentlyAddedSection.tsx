import { Trans } from "@lingui/react/macro"
import { memo } from "react"
import { Typography, Box } from "@mui/material"
import { HomeBookList } from "./HomeBookList"
import { useRecentlyAddedBooks } from "./useRecentlyAddedBooks"

export const RecentlyAddedSection = memo(function RecentlyAddedSection() {
  const recentlyAddedBooks = useRecentlyAddedBooks()

  return (
    <>
      {recentlyAddedBooks.length > 0 && (
        <Box>
          <Typography
            variant="h6"
            component="h1"
            sx={{
              padding: 1,
              paddingTop: 2,
            }}
          >
            <Trans>Recently added</Trans>
          </Typography>
          <HomeBookList
            data={recentlyAddedBooks}
            restoreScrollId="homeScreenRecentlyAddedBookList"
          />
        </Box>
      )}
    </>
  )
})
