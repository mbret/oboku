import { Chip, styled } from "@mui/material"

export const ConnectorStatusChip = styled(Chip)(
  function styleConnectorStatusChip({ theme }) {
    return {
      flexShrink: 0,
      marginLeft: theme.spacing(1),
    }
  },
)
