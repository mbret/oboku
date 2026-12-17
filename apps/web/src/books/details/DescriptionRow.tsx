import { Alert, styled } from "@mui/material"
import { Trans } from "@lingui/react/macro"
import { createElement, type ReactNode } from "react"
import { useBook } from "../states"
import { getMetadataFromBook } from "../metadata"
import { type DescriptionNode, parseBookDescription } from "../description"

const DescriptionDiv = styled("div")(function styleDescriptionDiv({ theme }) {
  return {
    ...theme.typography.body1,
    "& p, & ul, & ol, & blockquote": {
      marginBlock: 0,
    },
    "& * + :is(p, ul, ol, blockquote, div)": {
      marginTop: theme.spacing(1),
    },
  }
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
  const descriptionNodes = metadata.description
    ? parseBookDescription(metadata.description)
    : []

  if (descriptionNodes.length === 0) {
    return (
      <Alert severity="info">
        <Trans>No synopsis! Try to refresh metadata.</Trans>
      </Alert>
    )
  }

  return (
    <DescriptionDiv>
      {descriptionNodes.map(renderDescriptionNode)}
    </DescriptionDiv>
  )
}
