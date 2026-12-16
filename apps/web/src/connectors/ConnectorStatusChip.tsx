import { Chip, styled } from "@mui/material"

/** A chip at the end of a connector entry, which tells the state of the connector. */
export const ConnectorStatusChip = styled(Chip)(
  function styleConnectorStatusChip({ theme }) {
    return {
      flexShrink: 0,
      marginLeft: theme.spacing(1),
    }
  },
)
