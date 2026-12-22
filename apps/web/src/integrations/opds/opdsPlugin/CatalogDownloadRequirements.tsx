import { Trans } from "@lingui/react/macro"
import { Link } from "@mui/material"
import { links } from "@oboku/shared"

export function CatalogDownloadRequirements() {
  const obokuAddress = window.location.origin

  return (
    <Trans>
      Books download from your browser, straight from your catalog. Unless the
      connector uses oboku's server as a proxy, the catalog's CORS settings have
      to allow oboku's address, <b>{obokuAddress}</b>. On Komga, that setting is
      KOMGA_CORS_ALLOWEDORIGINS.{" "}
      <Link href={links.documentationOpds} target="_blank">
        Learn more
      </Link>
    </Trans>
  )
}
