import { Trans, useLingui } from "@lingui/react/macro"
import {
  Checkbox,
  FormControl,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  Radio,
  RadioGroup,
  Stack,
  Typography,
  styled,
} from "@mui/material"
import { useController } from "react-hook-form"
import { ControlledTextField } from "../../../common/forms/ControlledTextField"
import {
  hasImageCompressionOperation,
  type BookOptimizeFormValues,
} from "../form"
import { useBookOptimize } from "../BookOptimizeProvider"
import { useIsApplyingLocally } from "../apply/useApplyLocally"
import { KeyChip } from "../KeyChip"
import {
  CONVERTIBLE_IMAGE_FORMAT_NAMES,
  PRESERVABLE_IMAGE_FORMAT_NAMES,
} from "@oboku/archive-metadata/web"

const convertibleFormats = CONVERTIBLE_IMAGE_FORMAT_NAMES.join(", ")
const preservableFormats = PRESERVABLE_IMAGE_FORMAT_NAMES.join(", ")

const OptionStack = styled(Stack)(({ theme }) => ({
  border: `1px solid ${theme.palette.divider}`,
  borderRadius: theme.shape.borderRadius,
  padding: theme.spacing(1.5),
  gap: theme.spacing(1),
}))

const DimensionsStack = styled(Stack)(({ theme }) => ({
  flexDirection: "row",
  gap: theme.spacing(1),
}))

const ResizeDimensionsFormHelperText = styled(FormHelperText)(({ theme }) => ({
  margin: theme.spacing(1, 0),
}))

// Cast preserves FormHelperText's polymorphic `component` prop, which MUI's
// `styled` otherwise erases.
const OutputFormatFormHelperText = styled(FormHelperText)(({ theme }) => ({
  marginTop: -theme.spacing(0.5),
  marginBottom: theme.spacing(0.5),
})) as typeof FormHelperText

const getScreenResolution = (): string => {
  const ratio = window.devicePixelRatio || 1

  return `${Math.round(window.screen.width * ratio)} × ${Math.round(
    window.screen.height * ratio,
  )} px`
}

export function ImageCompressionOption() {
  // react-hook-form is on React Compiler's incompatible-library list.
  // TODO: drop this opt-out once React Compiler handles react-hook-form, and verify the form still tracks state correctly.
  "use no memo"

  const { t } = useLingui()
  const { bookId, control, isUploading } = useBookOptimize()
  const isApplyingLocally = useIsApplyingLocally(bookId)
  const isApplying = isApplyingLocally || isUploading
  const {
    field: { value: enabled, onChange: changeCompressionEnabled },
    fieldState: { error },
  } = useController({
    control,
    name: "compressImages",
    rules: {
      validate: (compressImages, values) =>
        !compressImages ||
        hasImageCompressionOperation(values) ||
        t`Set a maximum width or height when keeping the original format.`,
      deps: ["maxWidth", "maxHeight", "imageOutputMode"],
    },
  })
  const {
    field: { value: outputMode, onChange: changeOutputMode },
  } = useController({
    control,
    name: "imageOutputMode",
    rules: { deps: ["compressImages"] },
  })

  const screenResolution = getScreenResolution()

  return (
    <OptionStack>
      <FormControlLabel
        control={
          <Checkbox
            checked={enabled}
            disabled={isApplying}
            onChange={function toggleImageCompression(event) {
              changeCompressionEnabled(event.target.checked)
            }}
          />
        }
        label={t`Compress images`}
      />
      <Typography variant="body2" color="text.secondary">
        <Trans>
          Choose how eligible images are written and whether they should be
          resized.
        </Trans>
      </Typography>
      {enabled && (
        <>
          <FormControl component="fieldset" disabled={isApplying}>
            <FormLabel component="legend">
              <Trans>Output format</Trans>
            </FormLabel>
            <RadioGroup
              value={outputMode}
              onChange={function selectImageOutputMode(_event, value) {
                if (
                  value === "avif" ||
                  value === "original" ||
                  value === "webp"
                ) {
                  changeOutputMode(value)
                }
              }}
            >
              <Stack>
                <FormControlLabel
                  value="original"
                  control={<Radio />}
                  label={t`Keep original format`}
                />
                {outputMode === "original" && (
                  <OutputFormatFormHelperText>
                    <Trans>
                      {preservableFormats} images are resized in their original
                      format. All other image formats, including BMP, are left
                      unchanged.
                    </Trans>
                  </OutputFormatFormHelperText>
                )}
              </Stack>
              <Stack>
                <FormControlLabel
                  value="webp"
                  control={<Radio />}
                  label={t`Convert to WebP`}
                />
                {outputMode === "webp" && (
                  <OutputFormatFormHelperText>
                    <Trans>
                      {convertibleFormats} images are converted to WebP, even
                      without resize dimensions. References are updated, and all
                      other image formats are left unchanged.
                    </Trans>
                  </OutputFormatFormHelperText>
                )}
              </Stack>
              <Stack>
                <FormControlLabel
                  value="avif"
                  control={<Radio />}
                  label={t`Convert to AVIF`}
                />
                {outputMode === "avif" && (
                  <OutputFormatFormHelperText component="div">
                    <Trans>
                      {convertibleFormats} images are converted to AVIF with{" "}
                      <KeyChip label={t`Lossy compression`} />,{" "}
                      <KeyChip label={t`Quality 50/100`} />,{" "}
                      <KeyChip label={t`8-bit`} /> and{" "}
                      <KeyChip label="YUV 4:2:0" />. Original dimensions are
                      preserved unless resize limits are set. Source colors are
                      normalized to sRGB. The original ICC profile, EXIF, and
                      XMP metadata are not copied. References are updated, and
                      all other image formats are left unchanged.
                    </Trans>
                  </OutputFormatFormHelperText>
                )}
              </Stack>
            </RadioGroup>
          </FormControl>
          <FormControl
            component="fieldset"
            disabled={isApplying}
            error={Boolean(error)}
          >
            <FormLabel component="legend">
              <Trans>Resize dimensions</Trans>
            </FormLabel>
            <ResizeDimensionsFormHelperText>
              <Trans>
                Aspect ratio is preserved; leave either field empty to constrain
                only the other dimension.
              </Trans>
            </ResizeDimensionsFormHelperText>
            <DimensionsStack>
              <ControlledTextField<BookOptimizeFormValues>
                control={control}
                name="maxWidth"
                rules={{ deps: ["compressImages"] }}
                label={t`Max width (px)`}
                type="number"
                size="small"
                fullWidth
                disabled={isApplying}
              />
              <ControlledTextField<BookOptimizeFormValues>
                control={control}
                name="maxHeight"
                rules={{ deps: ["compressImages"] }}
                label={t`Max height (px)`}
                type="number"
                size="small"
                fullWidth
                disabled={isApplying}
              />
            </DimensionsStack>
            <ResizeDimensionsFormHelperText>
              <Trans>
                This device&apos;s screen has {screenResolution} physical
                pixels. Images larger than this won&apos;t look any sharper
                here.
              </Trans>
            </ResizeDimensionsFormHelperText>
            {error && <FormHelperText>{error.message}</FormHelperText>}
          </FormControl>
        </>
      )}
    </OptionStack>
  )
}
