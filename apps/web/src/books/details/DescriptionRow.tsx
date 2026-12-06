import { Alert, styled, Typography } from "@mui/material"
import { createElement, type ReactNode } from "react"
import { useBook } from "../states"
import { getMetadataFromBook } from "../metadata"
import { type DescriptionNode, parseBookDescription } from "../description"

const DescriptionDiv = styled("div")(({ theme }) => ({
  ...theme.typography.body1,
  "& p, & ul, & ol, & blockquote": {
    marginTop: 0,
    marginBottom: theme.spacing(1),
  },
  "& > :last-child": {
    marginBottom: 0,
  },
}))

const PlainTextTypography = styled(Typography)({
  whiteSpace: "pre-line",
})

const renderDescriptionNode = (
  node: DescriptionNode,
  index: number,
): ReactNode =>
  typeof node === "string"
    ? node
    : createElement(
        node.tag,
        { key: index },
        ...node.children.map(renderDescriptionNode),
      )

export const DescriptionRow = ({ bookId }: { bookId?: string }) => {
  const { data: book } = useBook({ id: bookId })

  const metadata = getMetadataFromBook(book)

  if (!metadata.description) {
    return <Alert severity="info">No synopsis! Try to refresh metadata.</Alert>
  }

  const description = parseBookDescription(metadata.description)

  if (description.format === "text") {
    return <PlainTextTypography>{description.text}</PlainTextTypography>
  }

  return (
    <DescriptionDiv>
      {description.nodes.map(renderDescriptionNode)}
    </DescriptionDiv>
  )
}
