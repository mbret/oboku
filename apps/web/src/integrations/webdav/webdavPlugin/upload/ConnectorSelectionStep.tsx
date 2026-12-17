import { memo } from "react"
import type { WebdavBackedType } from "../constants"
import { useConnectWebdav, type WebdavSession } from "../auth/useConnectWebdav"
import {
  UploadConnectorSelectionStep,
  type UploadConnectorSelectionStepProps,
} from "../../../../upload/UploadConnectorSelectionStep"

export const ConnectorSelectionStep = memo(function ConnectorSelectionStep({
  webdavUrl,
  ...props
}: Omit<
  UploadConnectorSelectionStepProps<WebdavSession>,
  "authenticate" | "connectorType"
> & {
  connectorType: WebdavBackedType
  webdavUrl?: string
}) {
  const authenticate = useConnectWebdav({
    connectorType: props.connectorType,
    webdavUrl,
  })

  return (
    <UploadConnectorSelectionStep<WebdavSession>
      {...props}
      authenticate={authenticate}
    />
  )
})
