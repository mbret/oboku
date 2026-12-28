import { i18n } from "@lingui/core"
import { t } from "@lingui/core/macro"
import { toastsSubject, type AppToast } from "./Toasts"
import { errorToMessage } from "../../errors/ErrorMessage"

export const notify = (notification: AppToast | "actionSuccess") => {
  if (notification === "actionSuccess") {
    toastsSubject.next({
      title: t`Action successful`,
      description: t`Action successful`,
      severity: "success",
    })
  } else {
    toastsSubject.next(notification)
  }
}

export const notifyError = (error: unknown) => {
  notify({
    title: t`Error`,
    description: errorToMessage(error, { i18n }),
    severity: "error",
  })
}

export * from "./Toasts"
