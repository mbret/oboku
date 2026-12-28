---
title: "Metadata Providers"
---

## &#x20;Series { #series }

- mangadex
- mangaupdates
- biblioreads
- comicvine

### Default order of priority

- user (your own data)
- mangadex
- mangaupdates
- biblioreads
- source (what the series' source reports)
- comicvine

## Books

#### Providers (by priority order)

- User information
- Directives
- File
- Catalog
- Source (what the book's source reports about its file)

For each detail of a book, such as its title or its authors, oboku shows the value of the highest provider that has one. It does not combine the values of several providers. The series of a book do not always follow this order: see [Series](/guides/series#when-the-file-and-the-catalog-disagree).

You can swap File and Catalog on a book's metadata providers screen.

The catalog entry is the best match oboku finds for the book in Google Books (when the server has a Google API key), Open Library and Project Gutenberg. Project Gutenberg is only asked about books that carry a Project Gutenberg identifier.

If the Catalog or File screen of a book shows no link or fewer identifiers than you expect, use **Refresh metadata** on the book.

To stop asking a catalog for your books, turn it off in Integrations, under Catalogs. Google Books is listed there only when the server has a Google API key.
