import { useMutation } from "@tanstack/react-query"
import { createCustomDialog } from "../common/dialogs/createCustomDialog"
import { RemoveShelfDialog } from "./RemoveShelfDialog"
import { type RemoveShelfVariables, useRemoveShelf } from "./useRemoveShelf"

const confirmRemoveShelf = (shelfId: string) =>
  createCustomDialog<RemoveShelfVariables>({
    render: function renderRemoveShelfDialog({ cancel, confirm }) {
      return (
        <RemoveShelfDialog
          shelfId={shelfId}
          onCancel={cancel}
          onConfirm={confirm}
        />
      )
    },
  }).promise

export const useRemoveShelfHandler = (
  options: { onSuccess?: (shelfId: string) => void } = {},
) => {
  const { mutateAsync: removeShelf } = useRemoveShelf({
    meta: { suppressGlobalErrorToast: true },
  })

  return useMutation({
    mutationFn: async function confirmThenRemoveShelf({
      _id,
    }: {
      _id: string
    }) {
      await removeShelf(await confirmRemoveShelf(_id))
    },
    onSuccess: function notifyShelfRemoved(_data, { _id }) {
      options.onSuccess?.(_id)
    },
  })
}
