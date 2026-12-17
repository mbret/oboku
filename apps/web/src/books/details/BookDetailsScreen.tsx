import { memo } from "react"
import { Trans, useLingui } from "@lingui/react/macro"
import Button from "@mui/material/Button"
import {
  CloudDownloadRounded,
  MenuBookOutlined,
  MoreVertOutlined,
} from "@mui/icons-material"
import { TopBarNavigation } from "../../navigation/TopBarNavigation"
import {
  Typography,
  Container,
  Stack,
  IconButton,
  styled,
  Tab,
  Tabs,
} from "@mui/material"
import {
  generatePath,
  type PathParam,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router"
import { useCancelBookDownload, useDownloadBook } from "../../download"
import { useBook } from "../states"
import { useLink } from "../../links/states"
import { useBookDownloadState } from "../../download/states"
import { useMetadataFromBook } from "../metadata"
import { CoverPane } from "./CoverPane"
import { bookActionsDrawerOverlay } from "../drawer/BookActionsDrawer"
import {
  useGoBackWhenRemoved,
  useHistoryOverlay,
} from "../../navigation/historyOverlays"
import { isDebugEnabled } from "../../debug/isDebugEnabled.shared"
import { Logger } from "../../debug/logger.shared"
import { ROUTES } from "../../navigation/routes"
import { Page } from "../../common/Page"
import { NotFoundPage } from "../../common/NotFoundPage"
import { BookDetailsTabPane } from "./BookDetailsTabPane"
import { BookMetadataTabPane } from "./BookMetadataTabPane"
import { formatList } from "./metadataProvider/formatters"

const TAB_PARAM = "tab"
const TABS = ["details", "metadata"] as const
type BookDetailsTab = (typeof TABS)[number]
const DEFAULT_TAB: BookDetailsTab = "details"

const isBookDetailsTab = (value: string | null): value is BookDetailsTab =>
  TABS.includes(value as BookDetailsTab)

const PageContainer = styled(Container)(({ theme }) => ({
  display: "flex",
  flexDirection: "column",
  gap: theme.spacing(2),
}))

const HeaderStack = styled(Stack)(({ theme }) => ({
  flexDirection: "column",
  gap: theme.spacing(1),
  paddingLeft: theme.spacing(2),
  paddingRight: theme.spacing(2),
  [theme.breakpoints.up("sm")]: {
    flexDirection: "row",
    gap: theme.spacing(3),
  },
}))

const HeaderTextStack = styled(Stack)(({ theme }) => ({
  alignItems: "center",
  flexFlow: "column",
  justifyContent: "center",
  paddingTop: 0,
  [theme.breakpoints.up("sm")]: {
    alignItems: "flex-start",
    justifyContent: "flex-start",
    paddingTop: theme.spacing(5),
  },
}))

const ItalicTypography = styled(Typography)({
  fontStyle: "italic",
})

const ActionsStack = styled(Stack)(({ theme }) => ({
  flexDirection: "row",
  gap: theme.spacing(1),
  marginBottom: theme.spacing(1),
  display: "flex",
  width: "100%",
  paddingLeft: theme.spacing(2),
  paddingRight: theme.spacing(2),
}))

const ActionButton = styled(Button)(({ theme }) => ({
  flex: 1,
  minWidth: 260,
  [theme.breakpoints.up("sm")]: {
    flex: "none",
  },
}))

export const BookDetailsScreen = memo(function BookDetailsScreen() {
  // React Compiler cannot lower this function yet, so it bails out here.
  // TODO: re-check on a newer React Compiler; drop this opt-out once it compiles.
  "use no memo"

  const { t } = useLingui()
  const navigate = useNavigate()
  const { mutate: downloadFile } = useDownloadBook()
  const cancelDownload = useCancelBookDownload()
  const { id = `-1` } = useParams<PathParam<typeof ROUTES.BOOK_DETAILS>>()
  const { data: book } = useBook({ id })
  useGoBackWhenRemoved(id, book)
  const downloadState = useBookDownloadState(book?._id)
  const { data: link } = useLink({ id: book?.links[0] })
  const metadata = useMetadataFromBook(book)
  const { open: openBookActionsDrawer } = useHistoryOverlay(
    bookActionsDrawerOverlay,
  )
  const [searchParams, setSearchParams] = useSearchParams()
  const rawTab = searchParams.get(TAB_PARAM)
  const currentTab: BookDetailsTab = isBookDetailsTab(rawTab)
    ? rawTab
    : DEFAULT_TAB

  if (isDebugEnabled()) {
    Logger.info(`BookDetailsScreen`, { book, link })
  }

  if (book === null) return <NotFoundPage />

  const authorNames = formatList(metadata?.authors) || t`Unknown`

  return (
    <Page>
      <TopBarNavigation color="transparent" showBack={true} />
      <PageContainer disableGutters>
        <HeaderStack>
          <CoverPane bookId={book?._id} />
          <HeaderTextStack>
            <Typography variant="body1">
              {metadata?.title || t`Unknown`}
            </Typography>
            <ItalicTypography variant="body2">
              <Trans>By {authorNames}</Trans>
            </ItalicTypography>
          </HeaderTextStack>
        </HeaderStack>
        <ActionsStack>
          {downloadState?.downloadState === "none" && (
            <ActionButton
              variant="outlined"
              color="primary"
              startIcon={<CloudDownloadRounded />}
              onClick={() => book && downloadFile(book)}
              disabled={!link}
            >
              <Trans>Download</Trans>
            </ActionButton>
          )}
          {downloadState?.downloadState === "downloading" && (
            <ActionButton
              variant="outlined"
              color="primary"
              onClick={() => book?._id && cancelDownload(book._id)}
            >
              <Trans>Downloading...</Trans>
            </ActionButton>
          )}
          {downloadState?.downloadState === "downloaded" && (
            <ActionButton
              variant="contained"
              color="primary"
              startIcon={<MenuBookOutlined />}
              onClick={() =>
                book?._id &&
                navigate(generatePath(ROUTES.READER, { id: book._id }))
              }
            >
              <Trans context="open the book">Read</Trans>
            </ActionButton>
          )}
          <IconButton
            aria-label={t`More actions`}
            onClick={() => {
              if (!book) return

              openBookActionsDrawer({
                bookId: book._id,
                actionsBlackList: ["goToDetails"],
              })
            }}
          >
            <MoreVertOutlined />
          </IconButton>
        </ActionsStack>
        <Tabs
          value={currentTab}
          indicatorColor="primary"
          onChange={(_e, value: BookDetailsTab) => {
            const next = new URLSearchParams(searchParams)
            next.set(TAB_PARAM, value)
            setSearchParams(next, { replace: true })
          }}
        >
          <Tab label={t`Details`} value="details" />
          <Tab label={t`Metadata`} value="metadata" />
        </Tabs>
        {currentTab === "details" ? (
          <BookDetailsTabPane bookId={id} />
        ) : (
          <BookMetadataTabPane bookId={id} />
        )}
      </PageContainer>
    </Page>
  )
})
