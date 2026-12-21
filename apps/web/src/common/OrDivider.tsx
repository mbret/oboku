import { useLingui } from "@lingui/react/macro"
import type React from "react"
import { Typography, useTheme } from "@mui/material"

export const OrDivider = ({ style }: { style?: React.CSSProperties }) => {
  const theme = useTheme()
  const { t } = useLingui()

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        marginTop: theme.spacing(2),
        marginBottom: theme.spacing(2),
        opacity: 0.5,
        ...style,
      }}
    >
      <div
        style={{
          borderBottom: `1px solid ${theme.palette.grey[600]}`,
          height: 1,
          width: "100%",
        }}
      />
      <div
        style={{
          marginLeft: theme.spacing(2),
          marginRight: theme.spacing(2),
        }}
      >
        <Typography
          variant="body2"
          sx={{
            textTransform: "uppercase",
          }}
        >
          {t`or`}
        </Typography>
      </div>
      <div
        style={{
          borderBottom: `1px solid ${theme.palette.grey[600]}`,
          width: "100%",
        }}
      />
    </div>
  )
}
