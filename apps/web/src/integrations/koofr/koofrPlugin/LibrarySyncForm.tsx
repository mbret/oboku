import { memo } from "react"
import type { KoofrLibrarySyncDocType } from "@oboku/shared"
import { ConnectorLibrarySyncForm } from "../../plugins/common/ConnectorLibrarySyncForm"
import type { LibrarySyncFormInternalProps } from "../../plugins/types"
import { useConnectKoofr } from "./connect"
import { koofrLocationsTree } from "./locationsTree"

const suppressGlobalErrorToast = { suppressGlobalErrorToast: true }

export const LibrarySyncForm = memo(function LibrarySyncForm(
  props: LibrarySyncFormInternalProps<KoofrLibrarySyncDocType>,
) {
  const connectKoofr = useConnectKoofr({ meta: suppressGlobalErrorToast })

  return (
    <ConnectorLibrarySyncForm
      {...props}
      connectorType="koofr"
      plugin={koofrLocationsTree}
      connect={connectKoofr}
    />
  )
})
