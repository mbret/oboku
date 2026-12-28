---
title: "Series"
description: Where oboku finds the series of a book, and how to fix it
---

oboku takes the series of a book from its [metadata providers](/guides/metadata-providers): what its file states, such as the series of an EPUB or of a comic's `ComicInfo.xml`, and what its catalog match states. oboku does not make a series from the name of a file or a folder.

A shelf that you make a series with the [`series`](/guides/directives#series) directive is a different thing: see [Shelves](/guides/shelves#shelves-vs-series).

## When the file and the catalog disagree

- If the catalog match is a Google Books volume that belongs to a series, the book shows that series. This is true also when File comes before Catalog on the book's metadata providers screen.
- Otherwise, the book shows the series of its file.

Google Books does not give the name of its series, so the book shows **Unnamed series**. To show the series of the file instead, set **External providers** to **Never** in the **Metadata** tab of the book, leave **File download** on and use **Force metadata refresh**. The book then takes nothing from a catalog.

## A book shows no series

1. In the **Metadata** tab of the book, turn **File download** on and use **Force metadata refresh**. A book whose metadata oboku fetched before it read series shows none until then.
2. If the file states no series, set the ISBN of the book in **User** on that tab, or use the [`isbn`](/guides/directives#isbn) or [`google-volume-id`](/guides/directives#google-volume-id-id) directive. Then refresh its metadata again. Only Google Books gives series, and only for some editions: it must be on in Integrations, and **External providers** must be allowed on the book.
