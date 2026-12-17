import { Navigate, type PathParam, useParams } from "react-router"
import { ROUTES } from "../navigation/routes"
import { findPluginByUrlSegment } from "./plugins/configure"

export function SourceIntegrationScreen() {
  const { type } = useParams<PathParam<typeof ROUTES.INTEGRATION>>()
  const IntegrationScreen = findPluginByUrlSegment(type)?.integration?.Screen

  if (!IntegrationScreen) {
    return <Navigate to={ROUTES.INTEGRATIONS} replace />
  }

  return <IntegrationScreen />
}
