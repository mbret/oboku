import { Box, type BoxProps, styled, Typography } from "@mui/material"
import { getBookDescriptionText } from "../description"

const DescriptionExcerptBox = styled(Box)(function styleDescriptionExcerptBox({
  theme,
}) {
  return {
    // The container queries below measure `lh` in this box's font.
    ...theme.typography.caption,
    flex: "1 1 0",
    minHeight: 0,
    containerType: "size",
  }
})

const DescriptionExcerptTypography = styled(Typography)({
  display: "none",
  overflow: "hidden",
  WebkitBoxOrient: "vertical",
  "@container (min-height: 1lh)": {
    display: "-webkit-box",
    WebkitLineClamp: 1,
  },
  "@container (min-height: 2lh)": {
    WebkitLineClamp: 2,
  },
})

/**
 * The description as plain text, in as many whole lines as the free height
 * holds, two at most. The last line ends with an ellipsis when the text does
 * not fit. Renders nothing for a description without text.
 */
export function BookDescriptionExcerpt({
  description,
  ...rest
}: { description: string } & BoxProps) {
  const text = getBookDescriptionText(description)

  if (!text) return null

  return (
    <DescriptionExcerptBox aria-hidden {...rest}>
      <DescriptionExcerptTypography variant="inherit" color="textSecondary">
        {text}
      </DescriptionExcerptTypography>
    </DescriptionExcerptBox>
  )
}
