import { useLingui } from "@lingui/react/macro"
import { memo } from "react"
import type { UploadBookComponentProps } from "../../plugins/types"
import { WebdavUploadBook } from "../../webdav/webdavPlugin/UploadBook"
import { useConfig } from "../../../config/useConfig"

export const UploadBook = memo(function UploadBook(
  props: UploadBookComponentProps<"server">,
) {
  const { data: config } = useConfig()
  const { t } = useLingui()

  return (
    <WebdavUploadBook
      {...props}
      connectorType="server"
      headerSubtitle={t`Connected to oboku server`}
      maxConnectors={1}
      webdavUrl={config?.API_WEBDAV_URL}
    />
  )
})
