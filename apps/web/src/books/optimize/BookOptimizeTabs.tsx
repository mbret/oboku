import type { MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { useLingui } from "@lingui/react/macro"
import { ErrorRounded } from "@mui/icons-material"
import { Tab, Tabs, styled } from "@mui/material"
import { useFormState } from "react-hook-form"
import { useBookOptimize } from "./BookOptimizeProvider"
import type { BookOptimizeFormValues } from "./form"
import { BOOK_OPTIMIZE_TABS, type BookOptimizeTab } from "./tabs"
import { useBookOptimizeTab } from "./useBookOptimizeTab"

// MUI raises a tab with an icon and a label from 48px to 72px. Keep 48px so the error icon does not move the page.
const FixedHeightTab = styled(Tab)({
  minHeight: 48,
})

const TAB_LABELS: Record<BookOptimizeTab, MessageDescriptor> = {
  [BOOK_OPTIMIZE_TABS.METADATA]: msg`Metadata`,
  [BOOK_OPTIMIZE_TABS.CONTENT]: msg`Content`,
}

const TAB_OF_FIELD: Record<keyof BookOptimizeFormValues, BookOptimizeTab> = {
  identifiers: BOOK_OPTIMIZE_TABS.METADATA,
  compressImages: BOOK_OPTIMIZE_TABS.CONTENT,
  imageOutputMode: BOOK_OPTIMIZE_TABS.CONTENT,
  maxWidth: BOOK_OPTIMIZE_TABS.CONTENT,
  maxHeight: BOOK_OPTIMIZE_TABS.CONTENT,
}

const isBookOptimizeField = (
  name: string,
): name is keyof BookOptimizeFormValues => Object.hasOwn(TAB_OF_FIELD, name)

const fieldsOfTab = (tab: BookOptimizeTab): (keyof BookOptimizeFormValues)[] =>
  Object.keys(TAB_OF_FIELD)
    .filter(isBookOptimizeField)
    .filter((field) => TAB_OF_FIELD[field] === tab)

export function BookOptimizeTabs() {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const { i18n, t } = useLingui()
  const { control, trigger } = useBookOptimize()
  const { errors } = useFormState({ control })
  const { tab: selectedTab, selectTab } = useBookOptimizeTab()
  const tabsWithFieldInError = new Set(
    Object.keys(errors)
      .filter(isBookOptimizeField)
      .filter((field) => errors[field] !== undefined)
      .map((field) => TAB_OF_FIELD[field]),
  )

  return (
    <Tabs
      value={selectedTab}
      indicatorColor="primary"
      onChange={function showErrorsOfLeftTabThenSelect(
        _event,
        nextTab: BookOptimizeTab,
      ) {
        void trigger(fieldsOfTab(selectedTab))
        selectTab(nextTab)
      }}
    >
      {Object.values(BOOK_OPTIMIZE_TABS).map(function renderTab(tab) {
        return (
          <FixedHeightTab
            key={tab}
            label={i18n._(TAB_LABELS[tab])}
            value={tab}
            icon={
              tabsWithFieldInError.has(tab) ? (
                <ErrorRounded color="error" titleAccess={t`Has errors`} />
              ) : undefined
            }
            iconPosition="end"
          />
        )
      })}
    </Tabs>
  )
}
