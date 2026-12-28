import { t } from "@lingui/core/macro"
import { type CreateDialogOptions, showDialog } from "./createDialog"

type ConfirmDialogAction = Omit<
  NonNullable<CreateDialogOptions<boolean>["actions"]>[number],
  "onAction"
>

type ConfirmDialogOptions = Omit<CreateDialogOptions<boolean>, "actions"> & {
  actions?: ConfirmDialogAction[]
}

export const createConfirmDialogOptions = (
  options: ConfirmDialogOptions = {},
): CreateDialogOptions<boolean> => {
  const actions = options.actions?.length ? options.actions : [{ title: t`Ok` }]

  return {
    ...options,
    title: options.title || t`Hold on a minute!`,
    message:
      options.message || t`Are you sure you want to proceed with this action?`,
    cancellable: options.cancellable ?? true,
    cancelResult: options.cancelResult ?? false,
    cancelButtonVariant: options.cancelButtonVariant ?? "contained",
    cancelButtonAutoFocus: options.cancelButtonAutoFocus ?? true,
    actions: actions.map((action) => ({
      ...action,
      variant: action.variant ?? "outlined",
      autoFocus: action.autoFocus ?? false,
      onAction: () => true,
    })),
  }
}

export const showConfirmDialog = async (
  options: ConfirmDialogOptions = {},
): Promise<boolean> =>
  (await showDialog(createConfirmDialogOptions(options)).promise) ?? false

export const createNotImplementedDialogOptions = (
  options: CreateDialogOptions = {},
): CreateDialogOptions => ({
  title: t`Not implemented`,
  message: t`Sorry this feature is not yet implemented`,
  dismissible: true,
  ...options,
})

export const createOfflineDialogOptions = (
  options: CreateDialogOptions = {},
): CreateDialogOptions => ({
  title: t`Offline is great but...`,
  message: t`You need to be online to proceed with this action`,
  ...options,
})

export const createUnknownErrorDialogOptions = (
  options: CreateDialogOptions = {},
): CreateDialogOptions => ({
  title: t`Oups, something went wrong!`,
  message: t`Something unexpected happened and oboku could not proceed with your action. Maybe you can try again?`,
  ...options,
})
