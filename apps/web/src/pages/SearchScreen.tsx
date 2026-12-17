import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { ExpandMore } from "@mui/icons-material"
import {
  Accordion as MuiAccordion,
  AccordionDetails,
  AccordionSummary,
  alpha,
  Box,
  InputBase,
  List,
  ListItemButton,
  ListItemText,
  styled,
  Typography,
} from "@mui/material"
import type React from "react"
import { useCallback, useMemo, useRef, useState } from "react"
import { generatePath, Link, useSearchParams } from "react-router"
import { useMount } from "react-use"
import { BookList } from "../books/lists"
import { ShelfList } from "../shelves/lists/ShelfList"
import { TopBarNavigation } from "../navigation/TopBarNavigation"
import { useShelvesForSearch } from "../search/useShelvesForSearch"
import { useSignalValue } from "reactjrx"
import { useBooksForSearch } from "../search/useBooksForSearch"
import { ListActionsToolbar } from "../search/list/ListActionsToolbar"
import { searchStateSignal } from "../search/states"
import { useConfig } from "../config/useConfig"
import { ROUTES } from "../navigation/routes"

const Accordion = styled(MuiAccordion)({
  ":before": {
    backgroundColor: "transparent",
  },
})

const SeeMore = ({
  size,
  search,
  type,
}: {
  size?: number
  search: string
  type: "book" | "shelf"
}) => {
  const { t } = useLingui()
  const resultCount = size ?? 0

  return (
    <List>
      <ListItemButton
        style={{ justifyContent: "center" }}
        component={Link}
        to={generatePath(ROUTES.SEARCH_RESULTS, {
          // will use /%20/ (space) instead of nothing and crashing
          search: search === `` ? ` ` : search,
          type,
        })}
      >
        <ListItemText
          style={{ textAlign: "center" }}
          primary={t`See more (${plural(resultCount, { one: "# result", other: "# results" })})`}
        />
      </ListItemButton>
    </List>
  )
}

const SearchInput = styled(InputBase)(({ theme }) => ({
  ".MuiInputBase-input": {
    padding: theme.spacing(1, 1, 1, 1),
    width: "100%",
  },
}))

const StyledForm = styled(`form`)(({ theme }) => ({
  position: "relative",
  borderRadius: theme.shape.borderRadius,
  backgroundColor: alpha(theme.palette.common.white, 0.15),
  "&:hover": {
    backgroundColor: alpha(theme.palette.common.white, 0.25),
  },
  marginLeft: 0,
  width: "100%",
}))

export const SearchScreen = () => {
  const { t } = useLingui()
  const [searchParams, setSearchParams] = useSearchParams()
  const { data: config } = useConfig()
  const searchMaxPreviewItems = config?.SEARCH_MAX_PREVIEW_ITEMS ?? 0
  const value = useSignalValue(searchStateSignal)
  const { data: shelves = [] } = useShelvesForSearch(value)
  const { data: books = [] } = useBooksForSearch(value)
  const inputRef = useRef<HTMLElement>(undefined)
  const [bookExpanded, setBookExpanded] = useState(true)
  const [shelvesExpanded, setShelvesExpanded] = useState(true)

  const onSubmit = useCallback((e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    inputRef.current?.blur()
  }, [])

  useMount(() => {
    searchStateSignal.update(searchParams.get("value") || "")
  })

  const bookCount = books.length
  const shelfCount = shelves.length
  const visibleShelves = useMemo(
    () => shelves.slice(0, searchMaxPreviewItems),
    [shelves, searchMaxPreviewItems],
  )

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column" as const,
        overflow: "hidden",
        flex: 1,
        height: "100%",
      }}
    >
      <TopBarNavigation
        showBack
        middleComponent={
          <StyledForm autoComplete="off" onSubmit={onSubmit}>
            <SearchInput
              placeholder={t`Alice in wonderland, myTag, ...`}
              value={value || ""}
              sx={{
                color: "inherit",
                width: "100%",
              }}
              inputRef={inputRef as any}
              autoFocus
              inputProps={{ "aria-label": t`Search` }}
              onChange={(e) => {
                searchStateSignal.update(e.target.value)
                setSearchParams(
                  {
                    value: e.target.value,
                  },
                  {
                    replace: true,
                  },
                )
              }}
            />
          </StyledForm>
        }
      />
      <ListActionsToolbar />
      <Box
        sx={{
          overflow: "auto",
        }}
      >
        <Accordion
          disableGutters
          elevation={0}
          expanded={bookExpanded}
          onChange={(_, expanded) => setBookExpanded(expanded)}
        >
          <AccordionSummary
            expandIcon={<ExpandMore />}
            aria-controls="panel1a-content"
          >
            <Typography>
              <Trans>Books ({bookCount})</Trans>
            </Typography>
          </AccordionSummary>
          <AccordionDetails
            {...(books.length && {
              style: {
                padding: 0,
              },
            })}
          >
            <Box
              sx={{
                height: "auto",
              }}
            >
              {books.length ? (
                <>
                  <BookList
                    data={books.slice(0, searchMaxPreviewItems)}
                    viewMode="list"
                    static
                  />
                  {(books.length ?? 0) > searchMaxPreviewItems && (
                    <SeeMore size={books.length} search={value} type="book" />
                  )}
                </>
              ) : (
                <Typography>
                  <Trans>No results</Trans>
                </Typography>
              )}
            </Box>
          </AccordionDetails>
        </Accordion>
        <Accordion
          disableGutters
          style={{ border: "none" }}
          elevation={0}
          expanded={shelvesExpanded}
          onChange={(_, expanded) => setShelvesExpanded(expanded)}
        >
          <AccordionSummary expandIcon={<ExpandMore />}>
            <Typography>
              <Trans>Shelves ({shelfCount})</Trans>
            </Typography>
          </AccordionSummary>
          <AccordionDetails
            {...(shelves.length && {
              style: {
                padding: 0,
              },
            })}
          >
            {shelves.length ? (
              <>
                <ShelfList data={visibleShelves} viewMode="list" static />
                {(shelves.length ?? 0) > searchMaxPreviewItems && (
                  <SeeMore size={shelves.length} search={value} type="shelf" />
                )}
              </>
            ) : (
              <Typography>
                <Trans>No results</Trans>
              </Typography>
            )}
          </AccordionDetails>
        </Accordion>
      </Box>
    </div>
  )
}
