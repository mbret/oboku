---
title: "Directives"
---

Directives are extra information you put on the contents of your library syncs to help oboku understand better what they are. Ideally they should not be required and have some limitations but they can come handy in some situation.

## **Overview**

Let's say you have a `solo leveling Vol.1.cbz` book on your drive. By default oboku will assume it's a manga (.cbz) and will open it as horizontal scrolling with a reading direction from right to left. This is because there are some default behavior oboku try to assume based on the extension of your book. Now, because this one happens to be a webtoon you want oboku to display it automatically vertically with a scrolling reading mode. To solve this you can use a directive directly on your file such as: `solo leveling Vol.1 [oboku~webtoon].cbz.`

Directives can be placed on files but also folders. Read the details of each directives to see what they do.

Directives are very similar to plex naming convention as an example [https://support.plex.tv/articles/naming-and-organizing-your-tv-show-files/](https://support.plex.tv/articles/naming-and-organizing-your-tv-show-files/).&#x20;

:::caution
Due to some current limitation, you may need to re-download a book for some directives to be active. For example if you download a .cbz file which is read from left to right, it will open as rtl since it's the default behavior. To fix it you need to add the ltr directive. However you will need to remove and re-download the local file to make the change effective.
:::

## Set directives without renaming

In the tree view of a [Koofr](/sources/koofr#sync-behavior) library sync, the directives button next to a folder or a file sets its directives, so you do not rename it. The library sync stores them, and they apply together with the directives in the name:

- On a folder: `shelf`, `not-shelf`, `ignore`, `tags`, `metadata-title`, `year` and `metadata-source-{source}-only`. To make a shelf a series, mark it in the app or use `series` in the name of its folder.
- On a file: `ignore`. The other directives of a file work only in its name: in the app, set the tags, the ISBN and the metadata options on the book itself.

The next sync applies them and refreshes the metadata of the books and shelves whose directives changed. A directive that the name already sets is locked in the tree view: where both give a value, such as a title for metadata, the name wins. `direction` and `webtoon` work only in a name.

## Limitations

When you are using a source which does not use IDs for its resources (such as webdav) renaming the files or folders will prevent oboku from knowing the resource has been renamed and thus will end up duplicating the contents. This limitation is directly tight to the limitation of the protocol of the sources. Using Google Drive or Dropbox for example does not have this problem and you can rename your contents whenever you want.

If you rename or move around contents you can always update the book's file in oboku manually.

## `tags`

```
my book [oboku~tags~manga].epub
my book [oboku~tags~manga,good,personal].epub
my folder [oboku~tags~manga]/
```

Specify list of tags for the given file or folder. If the directive is on the folder, the tags will be added to every sub files.

## `webtoon`

```
my book [oboku~webtoon].epub
```

Specify a book as webtoon content. Oboku will display the book vertically with a free scrolling experience. This can also be set on a manifest level and would be the recommended way of doing it.

## `metadata-ignore-file`

:::note
Files only
:::

```
my book [oboku~metadata-ignore-file].epub
```

Tells oboku to not use any information from the file itself to build the metadata. It can be useful if for example you don't want the cover to be the first image from the file or if the epub file is not good enough for you and contain invalid information.

Remember that the `file` provider takes priority over other providers such as the catalog, but not the `user` provider.

## `google-volume-id~{id}` { #google-volume-id-id }

:::note
Files only
:::

```
my book [oboku~google-volume-id~xDoiuklsd23].epub
```

Tells oboku to look the book up in Google Books by this volume id rather than guessing from the other information, which gives more accurate metadata. Google Books is only asked when the server has a [Google API key](/self-hosting/configuration/enable-features#enable-google-book-metadata).

## `metadata-ignore-sources`

:::note
Files only
:::

```
my book [oboku~metadata-ignore-sources].epub
```

Tells oboku to not fetch any metadata from external metadata providers. It only uses metadata from the book's source and file. You can use it when the external metadata are wrong and you want to stay as close to your file.

## `metadata-source-{source}-only`

:::note
Shelves only
:::

```
my series [oboku~metadata-source-comicvine-only]
```

Tells oboku to not fetch any metadata from providers other than the given one. Can be helpful depending of the type of series. For example mangadex is more designed towards manga and might give false positive if your series is a comic that could match some results on mangadex. You can see the list of supported [providers here](/guides/metadata-providers)

## `metadata-title~{value}` { #metadata-title-value }

:::note
Shelves only
:::

```
my series [oboku~metadata-title~More specific title]
```

Tells oboku to use this title instead of the folder name when looking for metadata. Sometimes it's easier to match some series metadata by using different title. Something you don't necessarily want as folder name but just very specific for metadata (eg: japanese title for manga).

## `series`

:::note
Shelves only
:::

```
my series [oboku~series]
```

Makes the shelf a series. oboku then looks for the metadata of the series at the [metadata providers](/guides/metadata-providers).

## `year~{value}` { #year-value }

:::note
Shelves only
:::

```
my series [oboku~series] [oboku~year~1999]
```

Tells oboku the year the series started, to find its metadata more accurately.

## `shelf`

```
my shelf/
  my folder [oboku~shelf]/
```

**Only usable on folders**. A folder inside a shelf is not a shelf by default. Use this directive to make it one. Its books then join it and the shelves above it.

When a folder has both `shelf` and `not-shelf`, `not-shelf` applies.

## `not-shelf`

```
my folder [oboku~not-shelf]/
```

**Only usable on folders**. Use this directive if you want to prevent the folder to be treated as a shelf. This is useful if you use a library sync that contains a lot of sub folders and you don't necessarily want to have a shelf for each folder (default behavior).

When using `not-shelf` on a folder, oboku will then use the default behavior for all children which means every folder directly under this folder will be a shelf by default, unless a folder above it is a shelf. Use this directive again if you need to ignore deeper folder. The books directly inside the folder join only the shelves above it, if any.

A book joins only the folders above it that are shelves. A folder that became a shelf in an earlier sync keeps its books once you mark it `not-shelf`, but gets no new ones. The shelf [becomes your own](/guides/shelves#shelves-that-leave-a-library-sync).

oboku also reads `no_collection`, the former name of this directive, so the folders marked with it keep working. Older versions of oboku read only `no_collection`: use that name with a self-hosted server that you have not updated.

## `ignore`

```
my book [oboku~ignore].epub
my folder [oboku~ignore]/
```

Will ignore the item or folder and its sub folders/items. A shelf that the folder became in an earlier sync [becomes your own](/guides/shelves#shelves-that-leave-a-library-sync).

## `direction`

```
my book [oboku~direction~ltr].epub
my book [oboku~direction~rtl].epub
```

**Only usable on files**. Override the default direction for a given book. By default oboku will use several strategies to detect the reading direction which are applied by order of priority as follow:

1. If the file is an `.epub` it will use **metadata** **direction**
2. Otherwise use directive if it exist
3. Otherwise if the file is a `.cbz` it will be **rtl**. (cbz is most commonly used for manga)
4. Finally if it's none of the cases above it will use **ltr**

## **`isbn`**

```
my book [oboku~isbn~1588989865].epub
```

**Only usable on files**. Tells oboku to use this isbn to extract metadata. This is a very useful directive if your content does not contains much information for oboku to get metadata from. By using this directive oboku will not look at the file but rather directly get metadata from external API based on the ISBN. This use case is useful if:

- Your `.epub` file is incomplete
- Your are using simple image archive such as `.cbz`, `.cbr`, ...
- Your file is above the recommended size of \~500mb
