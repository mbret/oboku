import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Features",
  description:
    "Everything oboku can do: read EPUB, Kindle books, comics, manga and PDF, listen to a book read aloud, sync from Google Drive, Dropbox, OneDrive, Synology, WebDAV or OPDS catalogs, read offline on any device, browse your library from reading apps over OPDS, sync your reading position with KOReader, send books to your Kindle, protect private content and self-host it.",
}

export default function FeaturesLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <>{children}</>
}
