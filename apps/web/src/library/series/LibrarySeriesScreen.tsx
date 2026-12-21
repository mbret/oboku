import { useLingui } from "@lingui/react/macro"
import { EmptyList } from "../../common/lists/EmptyList"

export function LibrarySeriesScreen() {
  const { t } = useLingui()

  return <EmptyList description={t`Your series will show here.`} />
}
