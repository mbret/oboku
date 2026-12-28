import { Trans } from "@lingui/react/macro"
import { Box, Typography, Button, Link, styled } from "@mui/material"
import { links } from "@oboku/shared"
import { getMetadataFromBook } from "../books/metadata"
import { useBook } from "../books/states"
import type { ReactNode } from "react"
import { useNavigate } from "react-router"
import {
  StreamerFileDrmError,
  StreamerFileNotSupportedError,
} from "../errors/errors.shared"

const ErrorBox = styled(Box)(function styleErrorBox({ theme }) {
  return {
    margin: "auto",
    maxWidth: 500,
    paddingLeft: theme.spacing(2),
    paddingRight: theme.spacing(2),
    display: "flex",
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "column",
  }
})

const MessageBox = styled(Box)(function styleMessageBox({ theme }) {
  return {
    marginBottom: theme.spacing(2),
  }
})

function BookErrorMessage({
  manifestError,
  bookTitle,
}: {
  manifestError: unknown
  bookTitle: ReactNode
}) {
  if (manifestError instanceof StreamerFileDrmError) {
    return (
      <>
        <Typography variant="h6" align="center">
          <Trans>This book has DRM</Trans>
        </Typography>
        <Typography align="center">
          <Trans>
            The store that sold <b>{bookTitle}</b> locked it to its own apps
            with DRM, so oboku cannot open it.{" "}
            <Link href={links.documentationKindleBooks} target="_blank">
              Learn more
            </Link>
          </Trans>
        </Typography>
      </>
    )
  }

  if (manifestError instanceof StreamerFileNotSupportedError) {
    return (
      <Typography>
        <Trans>
          Oups! it looks like the book <b>{bookTitle}</b> is not supported yet.
          If you would like to be able to open it please visit the{" "}
          <Link href={links.documentation} target="_blank">
            documentation
          </Link>{" "}
          and try to reach out.
        </Trans>
      </Typography>
    )
  }

  return (
    <>
      <Typography variant="h6" align="center">
        <Trans>Oups!</Trans>
      </Typography>
      <Typography align="center">
        <Trans>
          Sorry it looks like we are unable to load the book. If the problem
          persist try to restart the app. If it still does not work,{" "}
          <Link href={links.documentationSupport} target="_blank">
            contact us
          </Link>
        </Trans>
      </Typography>
    </>
  )
}

export const BookError = ({
  manifestError,
  bookId,
}: {
  manifestError: unknown
  bookId: string
}) => {
  const { data: book } = useBook({
    id: bookId,
  })
  const metadata = getMetadataFromBook(book)
  const bookTitle = metadata?.title
  const navigate = useNavigate()

  return (
    <ErrorBox>
      <MessageBox>
        <BookErrorMessage manifestError={manifestError} bookTitle={bookTitle} />
      </MessageBox>
      <Button onClick={() => navigate(-1)} variant="contained" color="primary">
        <Trans>Go back</Trans>
      </Button>
    </ErrorBox>
  )
}
