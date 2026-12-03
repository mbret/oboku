---
title: "Library Syncs"
description: Keep your library up to date with the books of your sources
---

A library sync keeps your library up to date with the books of a source. It covers one or more locations of that source: your whole Google Drive, a shared folder, or two folders on your NAS. Each time it runs, oboku adds the books that it finds there and turns their folders into collections.

Your books stay at their source. oboku keeps a reference to each file, and downloads the file from its source when you read the book. See [Where is my content stored?](/guides/adding-a-book#where-is-my-content-stored).

You can also add books one at a time. A library sync is the easier way to keep a large library: you organize the files at their source, and oboku follows.

:::caution
oboku cannot sync the books of stores such as Google Play Books, Rakuten Kobo or Kindle. These stores lock their books to their own apps.
:::

## Sources

You can create a library sync from these sources:

- [Google Drive](/sources/google-drive)
- [Dropbox](/sources/dropbox)
- [OneDrive](/sources/one-drive)
- [Koofr](/sources/koofr)
- [WebDAV](/sources/webdav)
- [Synology Drive](/sources/synology-drive)
- [OPDS catalog](/sources/opds)
- [Server files](/sources/server-files-self-host)

The page of a source tells what is specific to its syncs. A book from a web address or from your device has no library sync: add it as a single book.

## Add a library sync

1. Open **Sync**, then select **Add a sync**.
2. Select a source.
3. Select the locations to sync. Each source has its own form, and some need a [connector](/guides/connectors) first.
4. Optionally, set the [options](#options).
5. Select **Confirm**.

If your device is online, the first sync starts at once.

## When a sync runs

A sync runs only when you start it:

- When you create the library sync, if your device is online.
- When you select **Sync now**, in the actions of the sync or on its details page.

oboku does not sync on a schedule. After you add files at the source, select **Sync now** to add them to your library.

oboku's server reads the source and writes the result to your library, so a sync needs a connection to the internet. Your devices then receive the changes.

The **Sync** screen shows the state of each sync: **Syncing...**, the date of its last sync, or why its last sync did not succeed. When a sync ends, you get a **Sync finished** notification. The **Reports** tab shows what each sync did: how long it took, and how many books, collections, tags and book files it created or updated.

## What a sync does

Each time it runs, a sync reads all the locations that it covers:

- **Files become books.** A file that oboku already knows keeps its book, with its reading progress, bookmarks and tags. A new file gets a new book.
- **Folders become collections.** See [Collections](#collections).
- **The names of files and folders apply.** oboku reads the [directives](/guides/directives) in them. For example, a folder named `Manga [oboku~tags~manga]` gives the `manga` tag to each book inside it.
- **Metadata is fetched.** oboku fetches the metadata and the cover of each new book. It fetches them again for a book whose file changed, or that has no cover. See [Metadata providers](/guides/metadata-providers).

### How oboku knows a file

oboku identifies a file in a way that depends on its source. oboku identifies a Google Drive file by its ID, so you can move or rename a file in Google Drive and keep its book. oboku identifies a Koofr or WebDAV file by its path, so a move or a rename gives a new book. See [Identifier based on resource and source](/guides/resources-matching-and-sync#identifier-based-on-resource-and-source).

### A sync only adds

A sync creates and updates books, collections and tags. It never removes them:

- If you delete a file at its source, its book stays in your library.
- If you delete a folder at its source, its collection stays. See [Remove a collection](/guides/collections#remove-a-collection).
- If you remove a tag from the name of a file or folder, its books keep the tag.
- If you remove a book from your library while its file is still at the source, the next sync adds the file again, as a new book. To keep a file out of your library, mark it with the [`ignore`](/guides/directives#ignore) directive.

## Collections

oboku gives each folder of a sync one of these roles:

- A folder with no collection above it becomes a collection.
- A folder inside a collection is not a collection. Its books join the collection above it.
- A folder marked with the [`no_collection`](/guides/directives#no_collection) directive is not a collection. The folders directly inside it can become collections.
- A file or folder marked with the [`ignore`](/guides/directives#ignore) directive is left out, with everything inside it.

For example, a sync that covers a folder `Comics`:

```
Comics/                         collection "Comics"
  Batman/                       folder, its books join "Comics"
    Batman 01.cbz               book in "Comics"
```

The same folder, marked `no_collection`:

```
Comics [oboku~no_collection]/   not a collection
  Batman/                       collection "Batman"
    Batman 01.cbz               book in "Batman"
```

Which folders are at the top depends on the source. For example, the top folder of a Koofr sync is a Koofr place: see [Koofr](/sources/koofr#sync-behavior).

## Options

Each library sync has these options, on its creation form and on its details page:

- **Name**: the name that the **Sync** screen shows. If you leave it empty, the screen shows the name of the source.
- **Tags**: the tags that oboku gives to the books of the sync.
- **File download for new books**, under **Metadata fetching**: if you turn it off, oboku does not download the files of new books to read their metadata. The books that the sync already added keep their setting.

## Manage a library sync

To open the actions of a sync, select its **More actions** button on the **Sync** screen:

- **Go to details**: change the locations and the options of the sync, then select **Save**. The changes apply at the next sync.
- **Sync now**: start a sync.
- **Mark as protected**: lock the sync behind your app password. While your library is locked, the **Sync** screen hides the sync. See [Privacy & Parental (Secure) control](/guides/privacy-and-parental-secure-control).
- **Remove this sync**: remove the library sync. Its books and collections stay in your library.

## Share a library

Several people can sync the same location. For example, create a shared folder on your Google Drive and invite your friends to add books to it. Each of them adds the folder as a library sync in their own oboku account.

You all read the same books, but each of you has your own library, reading progress and settings.
