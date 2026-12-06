import { TopBarNavigation } from "../navigation/TopBarNavigation"
import { ListItem, ListItemText } from "@mui/material"
import { useShelves } from "../shelves/useShelves"
import { useBooks } from "../books/states"
import { PageContainer } from "../common/PageContainer"
import { PageSection } from "../common/PageSection"
import { Page } from "../common/Page"

export const StatisticsScreen = () => {
  const { data: books } = useBooks()
  const { data: shelvesAsArray = [] } = useShelves()

  return (
    <Page sx={{ overflow: "scroll" }} bottomGutter={false}>
      <TopBarNavigation title={"Statistics"} />
      <PageContainer disableGutters>
        <PageSection title="Books">
          <ListItem>
            <ListItemText primary="Total of books" secondary={books?.length} />
          </ListItem>
        </PageSection>
        <PageSection title="Collections">
          <ListItem>
            <ListItemText
              primary="Total of collections"
              secondary={shelvesAsArray.length}
            />
          </ListItem>
        </PageSection>
      </PageContainer>
    </Page>
  )
}
