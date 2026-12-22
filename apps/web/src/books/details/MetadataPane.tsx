import { formatBytes } from "@oboku/shared"
import { useLingui } from "@lingui/react/macro"
import { Box, List, ListItem, ListItemText, Stack } from "@mui/material"
import { TagsRow } from "./TagsRow"
import { DescriptionRow } from "./DescriptionRow"
import { MetadataItemList } from "./MetadataItemList"
import { useBook } from "../states"
import { getMetadataFromBook } from "../metadata"
import {
  formatBookMetadataDate,
  formatList,
} from "./metadataProvider/formatters"

export const MetadataPane = ({ bookId }: { bookId?: string }) => {
  const { t, i18n } = useLingui()
  const { data: book } = useBook({ id: bookId })

  const metadata = getMetadataFromBook(book)
  const unknownValue = t`unknown`
  const size = formatBytes(metadata.size, i18n.locales ?? i18n.locale)

  return (
    <Box>
      <Stack
        sx={{
          gap: 2,
        }}
      >
        <TagsRow bookId={book?._id} />
        <DescriptionRow bookId={book?._id} />
        <Stack
          sx={{
            flexDirection: "row",
            gap: 2,
            flexWrap: "wrap",
          }}
        >
          <MetadataItemList
            values={metadata.authors?.map((item) => ({ label: item }))}
            label={t`Authors`}
          />
          <MetadataItemList
            values={[{ label: metadata.publisher }]}
            label={t`Publisher`}
          />
        </Stack>
        <List
          sx={{ width: "100%", bgcolor: "background.paper" }}
          disablePadding
        >
          <ListItem disableGutters disablePadding>
            <ListItemText
              primary={t`Published date`}
              secondary={
                formatBookMetadataDate(metadata.date, i18n) ?? unknownValue
              }
            />
          </ListItem>
          <ListItem disableGutters disablePadding>
            <ListItemText
              primary={t`Language`}
              secondary={metadata.language ?? unknownValue}
            />
          </ListItem>
          <ListItem disableGutters disablePadding>
            <ListItemText
              primary={t`Subjects`}
              secondary={formatList(metadata.subjects) ?? unknownValue}
            />
          </ListItem>
          <ListItem disableGutters disablePadding>
            <ListItemText
              primary={t`Page count`}
              secondary={metadata.pageCount ?? unknownValue}
            />
          </ListItem>
          <ListItem disableGutters disablePadding>
            <ListItemText
              primary={t`File size`}
              secondary={size ?? unknownValue}
            />
          </ListItem>
        </List>
      </Stack>
    </Box>
  )
}
