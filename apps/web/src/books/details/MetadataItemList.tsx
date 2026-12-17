import { EditOutlined } from "@mui/icons-material"
import { Trans, useLingui } from "@lingui/react/macro"
import {
  Button,
  Chip,
  Stack,
  type StackProps,
  styled,
  Typography,
} from "@mui/material"
import { Link } from "react-router"
import type { DeepReadonlyArray } from "rxdb"

const StyledRoot = styled(Stack)(({ theme }) => ({
  alignItems: "flex-start",
  gap: theme.spacing(0.5),
}))

export const MetadataItemList = ({
  values,
  label,
  onEditClick,
  emptyLabel,
  ...rest
}: {
  values?: DeepReadonlyArray<{ label?: string; to?: string }>
  label: string
  emptyLabel?: string
  onEditClick?: () => void
} & StackProps) => {
  const { t } = useLingui()

  return (
    <StyledRoot {...rest}>
      <Stack
        sx={{
          flexDirection: "row",
          gap: 1,
          alignItems: "center",
        }}
      >
        <Typography
          sx={{
            fontWeight: "bold",
          }}
        >
          {label}
        </Typography>
        {!!onEditClick && (
          <Button
            size="small"
            variant="text"
            onClick={onEditClick}
            startIcon={<EditOutlined />}
          >
            <Trans>Edit</Trans>
          </Button>
        )}
      </Stack>
      <Stack
        sx={{
          flexDirection: "row",
          gap: 1,
          flexWrap: "wrap",
        }}
      >
        {!values?.length && (
          <Typography variant="caption">{emptyLabel ?? t`Unknown`}</Typography>
        )}
        {values?.map((item, index) => (
          <Chip
            label={item.label ?? t`unknown`}
            size="medium"
            key={index}
            style={{
              maxWidth: 320,
            }}
            {...(item.to && {
              clickable: true,
              to: item.to,
              component: Link,
            })}
          />
        ))}
      </Stack>
    </StyledRoot>
  )
}
