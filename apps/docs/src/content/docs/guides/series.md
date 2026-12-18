---
title: "Series"
description: Where oboku finds the series of a book, and how to fix it
---

The page of a book shows each series it belongs to, with its number in that series, such as `Berserk #3`. oboku takes the series from the book's [metadata providers](/guides/metadata-providers): what its file states, such as the series of an EPUB or of a comic's `ComicInfo.xml`, and what its catalog match states. oboku does not make a series from the name of a file or a folder.

A shelf that you make a series with the [`series`](/guides/directives#series) directive is a different thing: see [Shelves](/guides/shelves#shelves-vs-series).

## When the file and the catalog disagree

- If the catalog match is a Google Books volume that belongs to a series, the book shows that series. This is true also when File comes before Catalog on the book's metadata providers screen.
- Otherwise, the book shows the series of the provider that comes first.

Google Books does not give the name of its series. The book shows a series from Google Books as **Unnamed series**.

## A book shows no series

1. Use **Refresh metadata** on the book. A book whose metadata oboku fetched before it read series shows none until you refresh it.
2. If the file states no series, point the book at its catalog record with the [`isbn`](/guides/directives#isbn) or [`google-volume-id`](/guides/directives#google-volume-id-id) directive, then refresh its metadata again. A catalog states a series for some editions only.
