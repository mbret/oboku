import type { I18n } from "@lingui/core"
import { t } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import {
  CONVERTIBLE_IMAGE_FORMAT_NAMES,
  PRESERVABLE_IMAGE_FORMAT_NAMES,
  type WebArchiveUpdateAction,
} from "@oboku/archive-metadata/web"
import { FiberManualRecord } from "@mui/icons-material"
import {
  List,
  ListItem,
  ListItemIcon,
  Stack,
  Typography,
  styled,
} from "@mui/material"
import { Fragment, type ReactNode } from "react"
import { showConfirmDialog } from "../../../common/dialogs/presets"
import { KeyChip } from "../KeyChip"
import {
  CONTAINER_LABELS,
  identifierDestinations,
} from "../metadata/identifiers/containers"
import { identifierSchemeLabel } from "../metadata/identifiers/schemes"

const BulletListItemIcon = styled(ListItemIcon)(({ theme }) => ({
  minWidth: theme.spacing(3),
  fontSize: theme.typography.pxToRem(7),
}))

const UpdateContentStack = styled(Stack)({
  flex: 1,
  minWidth: 0,
})

function UpdateListItem({ children }: { children: ReactNode }) {
  return (
    <ListItem disableGutters alignItems="flex-start">
      <BulletListItemIcon>
        <FiberManualRecord fontSize="inherit" />
      </BulletListItemIcon>
      <UpdateContentStack>
        <Typography component="div" variant="body2">
          {children}
        </Typography>
      </UpdateContentStack>
    </ListItem>
  )
}

function MetadataTargetChips({ targets }: { targets: string[] }) {
  return targets.map(function renderMetadataTarget(target, index) {
    return (
      <Fragment key={target}>
        {index > 0 ? (
          <>
            {" "}
            <Trans context="between the last two items of a list">
              and
            </Trans>{" "}
          </>
        ) : null}
        <KeyChip label={target} />
      </Fragment>
    )
  })
}

type PatchMetadataAction = Extract<
  WebArchiveUpdateAction,
  { kind: "patch-metadata" }
>

const patchedContainerLabels = (
  { targets }: PatchMetadataAction,
  i18n: I18n,
): string[] => {
  const labels: string[] = []

  if (targets.comicInfo) labels.push(i18n._(CONTAINER_LABELS.comicInfo))
  if (targets.opf) labels.push(i18n._(CONTAINER_LABELS.opf))

  return labels
}

function MetadataUpdateItems({ action }: { action: PatchMetadataAction }) {
  const { i18n } = useLingui()
  const containers = patchedContainerLabels(action, i18n)
  const destinations = identifierDestinations(
    action.patch.identifiers,
    action.targets,
  )

  return (
    <>
      {action.patch.identifiers.map(
        function renderIdentifierUpdate(identifier, index) {
          const storedIn = (destinations[index] ?? []).map(
            function toContainerLabel(container) {
              return i18n._(CONTAINER_LABELS[container])
            },
          )
          const schemeLabel = identifierSchemeLabel(identifier.scheme, i18n)

          return storedIn.length === 0 ? (
            <UpdateListItem
              key={`set:${identifier.scheme}:${identifier.value}`}
            >
              <Trans>
                Drop <KeyChip label={schemeLabel} />{" "}
                <KeyChip label={identifier.value} />: no container in this book
                can carry it.
              </Trans>
            </UpdateListItem>
          ) : (
            <UpdateListItem
              key={`set:${identifier.scheme}:${identifier.value}`}
            >
              <Trans>
                Set <KeyChip label={schemeLabel} /> to{" "}
                <KeyChip label={identifier.value} /> in{" "}
                <MetadataTargetChips targets={storedIn} />.
              </Trans>
            </UpdateListItem>
          )
        },
      )}
      {(action.patch.removedIdentifiers ?? []).map(
        function renderIdentifierRemoval(identifier) {
          const schemeLabel = identifierSchemeLabel(identifier.scheme, i18n)

          return (
            <UpdateListItem
              key={`removed:${identifier.scheme}:${identifier.value}`}
            >
              <Trans>
                Remove <KeyChip label={schemeLabel} />{" "}
                <KeyChip label={identifier.value} /> from{" "}
                <MetadataTargetChips targets={containers} />.
              </Trans>
            </UpdateListItem>
          )
        },
      )}
    </>
  )
}

function ImageResizeUpdateItem({
  maxWidth,
  maxHeight,
  formats,
}: {
  maxWidth: number | undefined
  maxHeight: number | undefined
  formats: string
}) {
  if (maxWidth !== undefined && maxHeight !== undefined) {
    return (
      <UpdateListItem>
        <Trans>
          Resize eligible <KeyChip label={formats} /> images to fit within{" "}
          <KeyChip label={`${maxWidth} × ${maxHeight} px`} />.
        </Trans>
      </UpdateListItem>
    )
  }

  if (maxWidth !== undefined) {
    return (
      <UpdateListItem>
        <Trans>
          Resize eligible <KeyChip label={formats} /> images to a maximum width
          of <KeyChip label={`${maxWidth} px`} />.
        </Trans>
      </UpdateListItem>
    )
  }

  if (maxHeight !== undefined) {
    return (
      <UpdateListItem>
        <Trans>
          Resize eligible <KeyChip label={formats} /> images to a maximum height
          of <KeyChip label={`${maxHeight} px`} />.
        </Trans>
      </UpdateListItem>
    )
  }

  return null
}

function ImageCompressionUpdateItems({
  action,
}: {
  action: Extract<WebArchiveUpdateAction, { kind: "compress-images" }>
}) {
  const keepsOriginalFormat = action.config.outputMode === "original"
  const formats = (
    keepsOriginalFormat
      ? PRESERVABLE_IMAGE_FORMAT_NAMES
      : CONVERTIBLE_IMAGE_FORMAT_NAMES
  ).join(" · ")
  const convertedFormat = action.config.outputMode === "avif" ? "AVIF" : "WebP"

  return (
    <>
      <ImageResizeUpdateItem {...action.config} formats={formats} />
      {keepsOriginalFormat ? (
        <>
          <UpdateListItem>
            <Trans>Keep each resized image in its original format.</Trans>
          </UpdateListItem>
          <UpdateListItem>
            <Trans>Leave all other image formats unchanged.</Trans>
          </UpdateListItem>
        </>
      ) : (
        <>
          <UpdateListItem>
            <Trans>
              Convert <KeyChip label={formats} /> images to{" "}
              <KeyChip label={convertedFormat} />.
            </Trans>
          </UpdateListItem>
          <UpdateListItem>
            <Trans>Update references to converted images.</Trans>
          </UpdateListItem>
        </>
      )}
    </>
  )
}

function UpdateActionItems({ action }: { action: WebArchiveUpdateAction }) {
  return action.kind === "patch-metadata" ? (
    <MetadataUpdateItems action={action} />
  ) : (
    <ImageCompressionUpdateItems action={action} />
  )
}

function ApplyUpdateMessage({
  actions,
}: {
  actions: WebArchiveUpdateAction[]
}) {
  return (
    <Stack spacing={2}>
      <Typography variant="body2" color="text.secondary">
        <Trans>Review the updates that will be made before continuing.</Trans>
      </Typography>
      {actions.length > 0 && (
        <Stack spacing={0.5}>
          <Typography component="h3" variant="subtitle2">
            <Trans>Book updates</Trans>
          </Typography>
          <List dense disablePadding>
            {actions.map(function renderUpdateAction(action) {
              return <UpdateActionItems key={action.kind} action={action} />
            })}
          </List>
        </Stack>
      )}
      <Stack spacing={0.5}>
        <Typography component="h3" variant="subtitle2">
          <Trans>Downloaded file</Trans>
        </Typography>
        <List dense disablePadding>
          <UpdateListItem>
            <Trans>
              Replace the downloaded file on this device with the result.
            </Trans>
          </UpdateListItem>
        </List>
      </Stack>
    </Stack>
  )
}

export async function confirmApplyLocalUpdate(
  actions: WebArchiveUpdateAction[],
): Promise<boolean> {
  return showConfirmDialog({
    title: t`Before updating the book...`,
    message: <ApplyUpdateMessage actions={actions} />,
    actions: [{ title: t`Update book` }],
  })
}
