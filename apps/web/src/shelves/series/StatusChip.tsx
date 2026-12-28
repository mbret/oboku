import { CircleRounded, StarRounded } from "@mui/icons-material"
import type { MessageDescriptor } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { useLingui } from "@lingui/react/macro"
import { Chip, type ChipProps, Stack, Typography } from "@mui/material"
import type { ShelfMetadata } from "@oboku/shared"
import { memo } from "react"
import { formatNumber } from "../../i18n/format"

const seriesStatusLabels: Record<
  NonNullable<ShelfMetadata["status"]>,
  MessageDescriptor
> = {
  completed: msg({ message: "Completed", context: "status of a series" }),
  ongoing: msg({ message: "Ongoing", context: "status of a series" }),
  hiatus: msg({ message: "Hiatus", context: "status of a series" }),
  cancelled: msg({ message: "Cancelled", context: "status of a series" }),
  unknown: msg({ message: "Unknown", context: "status of a series" }),
}

const ratingFormat: Intl.NumberFormatOptions = {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
}

export const StatusChip = memo(function StatusChip({
  rating,
  status,
  ...rest
}: Pick<ShelfMetadata, "status" | "rating"> & ChipProps) {
  const { i18n } = useLingui()

  return (
    <Chip
      variant="filled"
      color="primary"
      label={
        <Stack
          direction="row"
          sx={{
            alignItems: "center",
            gap: 1,
          }}
        >
          <Typography
            variant="caption"
            sx={{
              lineHeight: "inherit",
              color: "inherit",
            }}
          >
            {i18n._(seriesStatusLabels[status ?? "unknown"])}
          </Typography>
          {typeof rating === "number" && (
            <Stack
              direction="row"
              sx={{
                alignItems: "center",
              }}
            >
              <StarRounded fontSize="small" sx={{ color: "inherit" }} />
              <Typography
                variant="caption"
                sx={{
                  lineHeight: "inherit",
                  fontWeight: "bold",
                  color: "inherit",
                }}
              >
                {formatNumber(rating, ratingFormat, i18n)}
              </Typography>
            </Stack>
          )}
        </Stack>
      }
      icon={
        <CircleRounded
          color={
            status === "ongoing"
              ? "success"
              : status === "completed"
                ? "info"
                : "disabled"
          }
        />
      }
      size="small"
      {...rest}
    />
  )
})
