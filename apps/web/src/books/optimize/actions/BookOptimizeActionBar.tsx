import type { I18n } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import {
  CloudUploadOutlined,
  RestoreOutlined,
  SaveOutlined,
} from "@mui/icons-material"
import {
  Button,
  LinearProgress,
  Stack,
  Typography,
  styled,
} from "@mui/material"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useObserve } from "reactjrx"
import { useBookOptimize } from "../BookOptimizeProvider"
import { buildUpdateActions } from "../apply/buildUpdateActions"
import {
  type ApplyLocallyProgress,
  useApplyLocally,
  useApplyLocallyProgress,
  useIsApplyingLocally,
} from "../apply/useApplyLocally"
import { getFileInspectionQueryOptions } from "../useFileInspection"

const ActionBarStack = styled(Stack)(function styleActionBarStack({ theme }) {
  return {
    position: "sticky",
    bottom: 0,
    gap: theme.spacing(1),
    paddingTop: theme.spacing(1),
    paddingBottom: theme.spacing(2),
    backgroundColor: theme.palette.background.default,
  }
})

const DEFAULT_APPLY_LOCALLY_PROGRESS: ApplyLocallyProgress = {
  phase: "preparing",
}

const toPercent = (value: number): number =>
  Math.min(100, Math.max(0, Math.round(value * 100)))

const getApplyLocallyProgressLabel = (
  progress: ApplyLocallyProgress,
  i18n: I18n,
): string => {
  if (progress.phase === "preparing") return i18n._(msg`Preparing book…`)

  if (progress.phase === "optimizing-images") {
    if (progress.progress === undefined) {
      return i18n._(msg`Optimizing images…`)
    }

    const percent = toPercent(progress.progress)

    return i18n._(msg`Optimizing images… ${percent}%`)
  }

  if (progress.phase === "rebuilding-book-file") {
    return i18n._(msg`Rebuilding book file…`)
  }

  if (progress.phase === "saving-locally") return i18n._(msg`Saving locally…`)

  return i18n._(msg`Refreshing report…`)
}

const getApplyCurrentValuesLocallyMutationKey = (bookId: string) => [
  "books",
  "optimize",
  bookId,
  "apply-current-values-locally",
]

function useApplyCurrentValuesLocally() {
  const { bookId, getValues, reset } = useBookOptimize()
  const queryClient = useQueryClient()
  const { applyLocally } = useApplyLocally({
    meta: { suppressGlobalErrorToast: true },
  })
  const { mutate: applyCurrentValuesLocally, isPending } = useMutation({
    mutationKey: getApplyCurrentValuesLocallyMutationKey(bookId),
    mutationFn: async function applyCurrentValuesLocally() {
      const values = getValues()
      const inspection = await queryClient.ensureQueryData(
        getFileInspectionQueryOptions(bookId),
      )
      const actions = buildUpdateActions(values, inspection)
      const didApply = await applyLocally({ actions, bookId })

      return didApply ? values : undefined
    },
    onSuccess: function resetAppliedValues(values) {
      if (values) reset(values)
    },
  })

  return { applyCurrentValuesLocally, isPending }
}

export function BookOptimizeActionBar() {
  const { i18n, t } = useLingui()
  const {
    canUpload: canUploadCurrentFile,
    bookId,
    isDirty,
    isValid,
    isUploading,
    uploadToSource,
    revertLocalChanges,
    canRevert,
    isReverting,
    uploadProgress$,
  } = useBookOptimize()
  const { applyCurrentValuesLocally, isPending: isApplyingCurrentValues } =
    useApplyCurrentValuesLocally()
  const applyLocallyProgress$ = useApplyLocallyProgress(bookId)
  const isApplyingLocally = useIsApplyingLocally(bookId)
  const isApplyLocallyWorkflowPending =
    isApplyingCurrentValues || isApplyingLocally

  const { data: applyLocallyProgress = DEFAULT_APPLY_LOCALLY_PROGRESS } =
    useObserve(applyLocallyProgress$)
  const { data: uploadProgress = 0 } = useObserve(uploadProgress$)

  const canUpload = canUploadCurrentFile && !isApplyLocallyWorkflowPending
  const canApplyLocally =
    isValid && isDirty && !isApplyLocallyWorkflowPending && !isUploading
  const applyLocallyVariant = canUpload ? "outlined" : "contained"
  const uploadVariant = canUpload ? "contained" : "outlined"

  const isApplying = isApplyLocallyWorkflowPending || isUploading
  const applyLocallyPercent =
    applyLocallyProgress.phase === "optimizing-images" &&
    applyLocallyProgress.progress !== undefined
      ? toPercent(applyLocallyProgress.progress)
      : undefined
  const applyLocallyProgressLabel = getApplyLocallyProgressLabel(
    applyLocallyProgress,
    i18n,
  )
  const uploadPercent = toPercent(uploadProgress)

  return (
    <ActionBarStack>
      {isApplyingLocally && (
        <Stack spacing={1}>
          <Typography variant="body2">{applyLocallyProgressLabel}</Typography>
          <LinearProgress
            variant={
              applyLocallyPercent === undefined
                ? "indeterminate"
                : "determinate"
            }
            value={applyLocallyPercent}
          />
        </Stack>
      )}
      {isUploading && (
        <Stack spacing={1}>
          <Typography variant="body2">
            <Trans>Uploading… {uploadPercent}%</Trans>
          </Typography>
          <LinearProgress
            variant={uploadPercent > 0 ? "determinate" : "indeterminate"}
            value={uploadPercent}
          />
        </Stack>
      )}
      <Button
        variant={applyLocallyVariant}
        fullWidth
        disabled={!canApplyLocally}
        startIcon={<SaveOutlined />}
        onClick={function applyCurrentBookValuesLocally() {
          applyCurrentValuesLocally()
        }}
      >
        {isApplyingLocally ? t`Applying locally…` : t`Apply locally`}
      </Button>
      <Button
        variant={uploadVariant}
        fullWidth
        disabled={!canUpload}
        startIcon={<CloudUploadOutlined />}
        onClick={() => {
          void uploadToSource()
        }}
      >
        {isUploading ? t`Uploading…` : t`Upload to its source`}
      </Button>
      {canRevert && (
        <Button
          variant="text"
          color="error"
          size="small"
          disabled={isApplying || isReverting}
          startIcon={<RestoreOutlined />}
          onClick={() => {
            void revertLocalChanges()
          }}
        >
          {isReverting ? t`Reverting…` : t`Revert local changes`}
        </Button>
      )}
    </ActionBarStack>
  )
}
