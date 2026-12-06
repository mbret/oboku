import { Alert, styled } from "@mui/material"
import { createElement, type ReactNode } from "react"
import { useBook } from "../states"
import { getMetadataFromBook } from "../metadata"
import { type DescriptionNode, parseBookDescription } from "../description"

const DescriptionDiv = styled("div")(({ theme }) => ({
  ...theme.typography.body1,
  "& p, & ul, & ol, & blockquote": {
    marginBlock: 0,
  },
  "& * + :is(p, ul, ol, blockquote, div)": {
    marginTop: theme.spacing(1),
  },
}))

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

  return (
    <DescriptionDiv>
      {parseBookDescription(metadata.description).map(renderDescriptionNode)}
    </DescriptionDiv>
  )
}
