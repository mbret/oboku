import { Trans } from "@lingui/react/macro"
import { Box, Typography, Button, Link } from "@mui/material"
import { links } from "@oboku/shared"
import { getMetadataFromBook } from "../books/metadata"
import { useBook } from "../books/states"
import { useNavigate } from "react-router"
import { StreamerFileNotSupportedError } from "../errors/errors.shared"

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

  if (manifestError instanceof StreamerFileNotSupportedError) {
    return (
      <Box
        sx={{
          margin: "auto",
          maxWidth: 500,
          paddingLeft: (theme) => theme.spacing(2),
          paddingRight: (theme) => theme.spacing(2),
          display: "flex",
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
        }}
      >
        <Box
          sx={{
            mb: 2,
          }}
        >
          <Typography>
            <Trans>
              Oups! it looks like the book <b>{bookTitle}</b> is not supported
              yet. If you would like to be able to open it please visit the{" "}
              <Link href={links.documentation} target="_blank">
                documentation
              </Link>{" "}
              and try to reach out.
            </Trans>
          </Typography>
        </Box>
        <Button
          onClick={() => navigate(-1)}
          variant="contained"
          color="primary"
        >
          <Trans>Go back</Trans>
        </Button>
      </Box>
    )
  }

  return (
    <Box
      sx={{
        margin: "auto",
        maxWidth: 500,
        paddingLeft: (theme) => theme.spacing(2),
        paddingRight: (theme) => theme.spacing(2),
        display: "flex",
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        flexDirection: "column",
      }}
    >
      <Box
        sx={{
          mb: 2,
        }}
      >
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
      </Box>
      <Button onClick={() => navigate(-1)} variant="contained" color="primary">
        <Trans>Go back</Trans>
      </Button>
    </Box>
  )
}
