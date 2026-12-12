---
title: "Shelves"
description: Group your books on shelves or in series
---

## Shelves vs Series

By default a shelf is a simple group of books. In order to start having more metadata and features enabled, you can turn a shelf into a series. By doing so, oboku will try to fetch metadata for existing matching series (eg: published year, publisher, number of books, etc). Series may also offer a better reading experience by suggesting continuation etc.

## Convert a shelf into a series

To make a shelf a series you can either mark it in the app or use a [Directives](/guides/directives).

## Remove a shelf

Open the actions of a shelf, select **Remove**, then confirm. Its books stay in your library.

If a library sync still finds the folder or the feed of a shelf, its next run adds the shelf back. The shelf comes back without your changes, such as its new name. When you remove such a shelf, the dialog shows **Don't let library syncs add it back**. If you select it, each library sync that covers the shelf stores the [`not-shelf`](/guides/directives#not-shelf) directive for the folder, and makes no shelf of it at its next runs. The folder keeps its name.

To undo this on a [Koofr](/sources/koofr#sync-behavior) or [Synology Drive](/sources/synology-drive#sync-behavior) library sync, clear the directive in its tree view. The library syncs of the other sources do not show their stored directives yet.

## Shelves that leave a library sync

A library sync never removes a shelf. When no library sync finds the folder of a shelf any more, the shelf becomes your own and keeps its books. This happens when you:

- delete the folder at its source
- mark the folder with the `not-shelf` or [`ignore`](/guides/directives#ignore) directive
- remove its location from the library sync
- remove the library sync

You can then remove the shelf, and no library sync adds it back. A library sync that stops early, such as an [OPDS](/sources/opds#limitations) sync over its limits, makes none of your shelves your own.

If a library sync finds the folder again, the shelf belongs to that library sync again and keeps your changes.

## Series metadata

Metadata are collected for series only and provide extra information when possible. We try to gather information such as rating, if the series is still ongoing, start year etc.

### Metadata Refresh

Metadata for a series are automatically refreshed on two occasion:

- **sync**: Your shelf will be refreshed if it has not been refreshed yet or if the link has been updated recently
- **manual**: You can force a metadata refresh manually on the shelf detail page.

The refresh of a shelf that no library sync covers does not read its source. It uses the name that its folder had at the last sync.
