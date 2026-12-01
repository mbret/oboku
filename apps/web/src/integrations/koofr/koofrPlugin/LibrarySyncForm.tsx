import { memo } from "react"
import { InputAdornment } from "@mui/material"
import { useForm } from "react-hook-form"
import type { KoofrLibrarySyncDocType } from "@oboku/shared"
import { ControlledConnectorSelector } from "../../../common/forms/ControlledConnectorSelector"
import { ControlledTextField } from "../../../common/forms/ControlledTextField"
import { TestConnection } from "../../../connectors/TestConnection"
import { useConnector } from "../../../connectors/useConnector"
import { LibrarySyncFormLayout } from "../../plugins/common/LibrarySyncFormLayout"
import {
  buildLibrarySyncSubmitPayload,
  getLibrarySyncFormBaseDefaults,
} from "../../plugins/common/librarySyncFormHelpers"
import type {
  LibrarySyncFormData,
  LibrarySyncFormInternalProps,
} from "../../plugins/types"
import { testKoofrConnection } from "./testKoofrConnection"

type KoofrFormData = LibrarySyncFormData<{
  connectorId: string
  directory: string
}>

export const LibrarySyncForm = memo(function LibrarySyncForm({
  librarySync,
  onSubmit,
  submitLabel,
}: LibrarySyncFormInternalProps<KoofrLibrarySyncDocType>) {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const { control, handleSubmit, watch } = useForm<KoofrFormData>({
    mode: "onChange",
    defaultValues: {
      ...getLibrarySyncFormBaseDefaults(librarySync),
      connectorId: librarySync?.data_v2?.connectorId ?? "",
      directory: librarySync?.data_v2?.directory ?? "",
    },
  })
  const connectorId = watch("connectorId")
  const directory = watch("directory")
  const { data: connector } = useConnector({
    id: connectorId || undefined,
    type: "koofr",
  })

  return (
    <LibrarySyncFormLayout
      control={control}
      onSubmit={handleSubmit(function submitKoofrLibrarySync(data) {
        onSubmit(
          buildLibrarySyncSubmitPayload(data, {
            connectorId: data.connectorId,
            directory: data.directory,
          }),
        )
      })}
      submitLabel={submitLabel}
    >
      <ControlledTextField
        name="directory"
        label="Directory"
        helperText="A folder of your Koofr storage. Leave it empty to sync all of it."
        control={control}
        rules={{ required: false }}
        fullWidth
        slotProps={{
          input: {
            startAdornment: <InputAdornment position="start">/</InputAdornment>,
          },
        }}
      />
      <ControlledConnectorSelector
        control={control}
        name="connectorId"
        rules={{ required: true }}
        connectorType="koofr"
      />
      <TestConnection
        connectionData={{
          url: "",
          username: connector?.username ?? "",
          passwordAsSecretId: connector?.passwordAsSecretId ?? "",
          directory: directory || undefined,
        }}
        connectorType="koofr"
        testConnection={testKoofrConnection}
      />
    </LibrarySyncFormLayout>
  )
})
