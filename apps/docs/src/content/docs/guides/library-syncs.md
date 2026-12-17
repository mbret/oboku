---
title: "Library Syncs"
description: Keep your library up to date with the books of your sources
---

A library sync keeps your library up to date with the books of a source. It covers one or more locations of that source: a folder on your NAS, your whole Koofr account, or the files that you picked in Google Drive. Each time a library sync runs, oboku adds the books that it finds there and turns their folders into shelves.

Your books stay at their source. oboku keeps a reference to each file, and downloads the file from its source when you read the book. See [Where is my content stored?](/guides/adding-a-book#where-is-my-content-stored).

You can also add books one at a time. A library sync is the easier way to keep a large library: oboku adds the books and their shelves for you.

:::caution
oboku cannot sync the books of stores such as Google Play Books, Rakuten Kobo or Kindle. These stores lock their books to their own apps.
:::

## Library syncs, connectors and books

Three things work together, and each one keeps working without the library sync:

- A **library sync** is a setup. It tells oboku which locations of a source to read, and with which options. It holds no book.
- A [**connector**](/guides/connectors) is a saved login to a server, such as your Koofr account or your WebDAV server. A library sync of such a source reads the source through one connector.
- A **book** is an entry of your library. Each book keeps its own reference to its file: the source, the place of the file there and, for a source with connectors, the connector to download it with.

A sync creates books, and after that each book stands alone:

- If you [remove a library sync](#manage-a-library-sync), its books and shelves stay, and you can still download and read them. Only the sync stops.
- If you delete a connector, the books that download through it lose access to their file. See [Delete a connector](/guides/connectors#delete-a-connector).

One library sync is enough for an account or a server. To change what it covers, edit its locations on its details page. If you remove a library sync and create it again with the same connector, the new one finds the books that are already in your library and adds no copy of them.

## Sources

You can create a library sync from these sources:

- [Google Drive](/sources/google-drive)
- [Dropbox](/sources/dropbox)
- [OneDrive](/sources/one-drive)
- [Koofr](/sources/koofr)
- [WebDAV](/sources/webdav)
- [Synology Drive](/sources/synology-drive)
- [Synology File Station](/sources/synology-file-station)
- [OPDS catalog](/sources/opds)
- [Server files](/sources/server-files-self-host)

The page of a source tells what is specific to its library syncs. On a self-hosted instance, some sources need [configuration](/self-hosting/configuration) first. A book from a web address or from your device has no library sync: add it as a single book.

## What a library sync covers

What a library sync reads depends on its source:

- **Google Drive and OneDrive**: only the files and folders that you pick. A folder that you pick does not add the files inside it, so pick those files too.
- **The other sources**: the content of the folders, or of the catalog feed, that the library sync covers. Each sync reads that content again, so it finds the files that you added since the last sync.

## Add a library sync

1. Open **Sync**, then select **Add a sync**.
2. Select a source.
3. Select the locations to sync. Each source has its own form, and some need a [connector](/guides/connectors) first.
4. Optionally, set the [options](#options).
5. Select **Confirm**.

If your device is online, the first sync starts at once.

## When a sync runs

A library sync runs only when you start it:

- When you create the library sync, if your device is online.
- When you select **Sync now**, in the actions of the library sync or on its details page.

oboku does not sync on a schedule. After you add files at the source, select **Sync now** to add them to your library. With Google Drive or OneDrive, pick the new files in the library sync first.

oboku's server reads the source and writes the result to your library, so a sync needs a connection to the internet. Your devices then receive the changes.

:::caution
While a sync runs, wait for it to finish before you add books from its source one at a time. A sync reads the books of your library when it starts. If you add a book from a file that the sync also covers, the sync can add the file a second time, as another book. The next sync keeps both books, so remove one of them.
:::

The **Sync** screen shows the state of each library sync: **Syncing...**, the date of its last sync, or why its last sync did not succeed. The details page of a library sync shows the same state. When a sync ends, you get a **Sync finished** notification. The **Reports** tab shows what each sync did: how long it took, and how many books, shelves, tags and book files it created or updated.

Select **Show details** on a report to list:

- Each book, shelf, tag and book file that the sync created.
- Each tag and shelf that the sync gave to a book.
- Each book whose metadata the sync fetched.
- Each book and shelf whose metadata the sync did not refresh, because its file or folder is on another connector or account.

## What a sync does

Each sync reads all the locations that its library sync covers:

- **Files become books.** A file that oboku already knows keeps its book, with its reading progress, bookmarks and tags. A new file gets a new book.
- **Folders become shelves.** See [Shelves](#shelves).
- **The names of files and folders apply.** oboku reads the [directives](/guides/directives) in them. For example, a folder named `Manga [oboku~tags~manga]` gives the `manga` tag to each book inside it.
- **Metadata is fetched.** oboku fetches the metadata and the cover of each new book. It fetches them again for a book whose file changed, or that has no cover. See [Metadata providers](/guides/metadata-providers).

### How oboku knows a file

oboku identifies a file in a way that depends on its source:

- oboku identifies a Google Drive file by its ID. If you move or rename the file in Google Drive, it keeps its book.
- oboku identifies a Koofr file by its place and its path, and keeps the MD5 of its content. If you move or rename the file in Koofr, the next sync finds its book by that MD5, so it keeps its book. The sync then fetches the metadata of the book again. See [Book identity](/sources/koofr#book-identity) for when a moved file gets a new book.
- oboku identifies a WebDAV file by its path. If you move or rename the file, it gets a new book.
- oboku identifies a Synology File Station file by its path, and keeps its size and last-modified date. If you move or rename the file, the next sync finds its book by its size, date and extension, so it keeps its book. See [Book identity](/sources/synology-file-station#book-identity) for when a moved file gets a new book.

See [Identifier based on resource and source](/guides/resources-matching-and-sync#identifier-based-on-resource-and-source).

### A sync only adds

A sync creates and updates books, shelves and tags. It never removes them:

- If you delete a file at its source, its book stays in your library.
- If you delete a folder at its source, its shelf stays and becomes your own. See [Shelves that leave a library sync](/guides/shelves#shelves-that-leave-a-library-sync).
- If you remove a tag from the name of a file or folder, its books keep the tag.
- If you remove a book from your library while its file is still at the source, the next sync adds the file again, as a new book. To keep a file out of your library, mark it with the [`ignore`](/guides/directives#ignore) directive.

## Shelves

oboku gives each folder of a library sync one of these roles:

- A folder with no shelf above it becomes a shelf.
- A folder inside a shelf is not a shelf by default. Its books join the shelf above it. The [`shelf`](/guides/directives#shelf) directive makes it a shelf too.
- A folder marked with the [`not-shelf`](/guides/directives#not-shelf) directive is not a shelf. The folders directly under it are shelves by default.
- A file or folder marked with the [`ignore`](/guides/directives#ignore) directive is left out, with everything inside it.

The folders at the top of a library sync depend on its source:

- **Google Drive, OneDrive, Dropbox, Synology Drive and Synology File Station**: the folders that you pick.
- **Koofr**: the places of your account. See [Koofr](/sources/koofr#sync-behavior).
- **WebDAV and Server files**: the folders inside the folder that the library sync starts from. That folder is not a shelf.
- **OPDS catalog**: see [Which feed to sync](/sources/opds#which-feed-to-sync).

For example, a library sync whose top folder is `Comics`:

```
Comics/                         shelf "Comics"
  Batman/                       folder, its books join "Comics"
    Batman 01.cbz               book in "Comics"
```

The same folder, marked `not-shelf`:

```
Comics [oboku~not-shelf]/       not a shelf
  Batman/                       shelf "Batman"
    Batman 01.cbz               book in "Batman"
```

## Options

Each library sync has these options, on its creation form and on its details page:

- **Name**: the name that the **Sync** screen shows. If you leave it empty, the screen shows a label made from the source and the locations of the library sync.
- **Tags**: the tags that oboku gives to the books of the library sync.
- **File download for new books**, under **Metadata fetching**: if you turn it off, oboku does not download the files of new books to read their metadata. The books that the library sync already added keep their setting.

## Manage a library sync

To open the actions of a library sync, select the ⋮ button next to it on the **Sync** screen:

- **Go to details**: change the locations and the options of the library sync, then select **Save**. The changes apply at the next sync.
- **Sync now**: start a sync.
- **Mark as protected**: lock the library sync behind your app password. While your library is locked, the **Sync** screen hides the library sync. See [Privacy & Parental (Secure) control](/guides/privacy-and-parental-secure-control).
- **Remove this sync**: remove the library sync. Its books and shelves stay in your library, and its shelves become your own. You can still download and read the books, because each book keeps its own reference to its file. Keep the connector of the library sync: see [Delete a connector](/guides/connectors#delete-a-connector).

## Share a library

Several people can sync the same folder. For example, share a Dropbox folder with your friends, and let them add books to it. Each of them adds the folder as a library sync in their own oboku account. With Google Drive or OneDrive, each of them picks the files to sync.

You all read the same books, but each of you has your own library, reading progress and settings.
