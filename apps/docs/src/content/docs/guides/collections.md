---
title: "Collections"
description: Group your books by shelves or series
---

## Collections vs Series

By default a shelve is a collection, a simple folder containing items. In order to start having more metadata and features enabled, you can turn a collection into a series. By doing so, oboku will try to fetch metadata for existing matching series (eg: published year, publisher, number of books, etc). Series may also offer a better reading experience by suggesting continuation etc.

## Convert a collection into a series

To make a collection a series you can either mark it in the app or use a [Directives](/guides/directives).

## Remove a collection

Open the actions of a collection, then select **Remove**. Its books stay in your library.

If a library sync still finds the folder or the feed of a collection, its next run adds the collection back. The collection comes back without your changes, such as its new name. To keep a folder out of your collections, mark it with the [`no_collection`](/guides/directives#no_collection) directive before you remove its collection.

## Collections that leave a library sync

A library sync never removes a collection. When no library sync finds the folder of a collection any more, the collection becomes your own and keeps its books. This happens when you:

- delete the folder at its source
- mark the folder with the `no_collection` or [`ignore`](/guides/directives#ignore) directive
- remove its location from the library sync
- remove the library sync

You can then remove the collection, and no library sync adds it back. A library sync that stops early, such as an [OPDS](/sources/opds#limitations) sync over its limits, makes none of your collections your own.

If a library sync finds the folder again, the collection belongs to that library sync again and keeps your changes.

## Series metadata

Metadata are collected for series only and provide extra information when possible. We try to gather information such as rating, if the series is still ongoing, start year etc.

### Metadata Refresh

Metadata for a series are automatically refreshed on two occasion:

- **sync**: Your collection will be refreshed if it has not been refreshed yet or if the link has been updated recently
- **manual**: You can force a metadata refresh manually on the collection detail page.

The refresh of a collection that no library sync covers does not read its source. It uses the name that its folder had at the last sync.
