import { useLingui } from "@lingui/react/macro"
import { TopBarNavigation } from "../navigation/TopBarNavigation"
import { ListItem, ListItemText } from "@mui/material"
import { useShelves } from "../shelves/useShelves"
import { useBooks } from "../books/states"
import { PageContainer } from "../common/PageContainer"
import { PageSection } from "../common/PageSection"
import { Page } from "../common/Page"

export const StatisticsScreen = () => {
  const { t } = useLingui()
  const { data: books } = useBooks()
  const { data: shelvesAsArray = [] } = useShelves()

  return (
    <Page sx={{ overflow: "scroll" }} bottomGutter={false}>
      <TopBarNavigation title={t`Statistics`} />
      <PageContainer disableGutters>
        <PageSection title={t`Books`}>
          <ListItem>
            <ListItemText
              primary={t`Total of books`}
              secondary={books?.length}
            />
          </ListItem>
        </PageSection>
        <PageSection title={t`Shelves`}>
          <ListItem>
            <ListItemText
              primary={t`Total of shelves`}
              secondary={shelvesAsArray.length}
            />
          </ListItem>
        </PageSection>
      </PageContainer>
    </Page>
  )
}
