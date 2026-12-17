import type { SourceType } from "@oboku/shared"
import { generatePath } from "react-router"
import { ROUTES } from "../../navigation/routes"

/** A source's segment in the app's URLs: its type, in lower case. */
export const toSourceUrlSegment = (type: SourceType) => type.toLowerCase()

export const getSourceIntegrationPath = (type: SourceType) =>
  generatePath(ROUTES.INTEGRATION, { type: toSourceUrlSegment(type) })
