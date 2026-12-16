---
title: "Synology File Station"
---

The Synology File Station source reads the shared folders of a Synology NAS through File Station, the file manager of DSM. It needs no extra package on the NAS and signs in with a DSM account.

## Prefer Synology Drive when you can

If your NAS runs the Synology Drive Server package, use the [Synology Drive](/sources/synology-drive) source instead. Synology Drive gives each file an id that stays the same when you move or rename the file, so a book always keeps its file.

File Station gives a file no such id. oboku identifies a file by its path in its shared folder, such as `/books/Dune.epub`, so a book can lose its file when you move or rename it: see [Book identity](#book-identity). Use File Station when you cannot or do not want to install Synology Drive Server.

## Book identity

oboku identifies a File Station book by its connector and its path. It also keeps the size and the last-modified date of the book's file. File Station gives no id and no fingerprint of a file's content, so oboku uses these two instead.

If you move or rename a file on the NAS, the next library sync of its connector finds its book: a new file with the same size, date and extension, while the NAS no longer has the old path. The book keeps its reading progress, tags and shelves. It joins the shelves of its new folders, and stays in those of its old ones.

If several new files match, such as two copies of one file, the book goes to the one with the name of its old file, without its [directives](/guides/directives). The same rule applies when several books whose file is gone match.

A library sync creates a new book instead when:

- in the case above, no single new file has the name of the old file;
- the file got a new date in the move. A copy, or a download followed by an upload, usually gives one;
- no library sync read the file's size and date before the move, such as for a book that you added by hand and that no library sync covers.

In a rare case, a library sync gives a book the wrong file: you delete a book's file, and an unrelated new file with the same size, date and extension appears in the same sync. The new file then gets the old book's reading progress, highlights and tags.

If you move a folder that is a shelf, the next sync makes a new shelf of it. If you move or rename a folder or a file that a library sync picks, the sync fails until you pick it again in the library sync. A library sync of Everything does not fail: it lists the shared folders again.

## Sync behavior

A Synology File Station library sync covers either **Everything** or the folders and files that you pick.

- **Everything** covers each shared folder that the account can read. Each sync lists them again, so it also takes what you add later, such as a new shared folder.
- To pick folders and files, select **Pick folders and files**. oboku signs in with the connector first. Then the picker shows the shared folders that the account can read. You can pick a whole shared folder.
- A folder that you pick comes with everything inside it. If you pick a folder and also an item inside it, the sync ignores the second pick: the item comes with the folder.
- The picker and the sync leave out the folders that DSM keeps for itself: `#recycle` and the folders whose name starts with `@`, such as `@eaDir`.
- To remove picks, tick them in the tree below the picker, then select the delete button. A pick that File Station no longer finds, such as a folder that you moved, stays in the tree as **Not found**, so you can remove it and pick the folder again.
- While **Everything** is checked, the sync ignores your picks but keeps them. Uncheck it to sync only your picks again.

Below the picker, the form shows a tree of what the sync covers, as your library will hold it:

- To see the tree, select **Connect** in its frame. **Pick folders and files** connects too. While oboku remembers your master password, the form connects on its own. If the NAS ends the session, for example after a restart, **Connect** shows again.
- In the tree and in the picker, an open folder loads its content again when you come back to oboku's tab, and every minute. It then shows the changes that you made on the NAS. If that load fails, the folder keeps the content that it shows. If a folder fails to load when you open it, oboku shows an error.
- Each pick is at the top of the tree. A pick inside another pick shows only inside it. A folder at the top of the tree becomes a shelf, and the books of the folders inside it join it.
- With Everything, the shared folders are at the top of the tree. Each one becomes a shelf, as if you picked it.
- To make the folders inside a picked folder the shelves, mark the picked folder as **Not a shelf**. Select the directives button next to its name, then set **Shelf** to **Not a shelf**. See the [`not-shelf` directive](/guides/directives#not-shelf).
- The directives button next to each folder and file also sets its other [directives](/guides/directives#set-directives-without-renaming), such as **Ignore**. You do not need to rename a folder or a file for oboku.
- The [directives](/guides/directives) in the names of your folders and files apply too. The tree shows the folders that become shelves, those that are not, and the items that are ignored. A lock marks what a name sets, which the tree view cannot change.

oboku stores a directive that you set in the tree under the path of its folder or file. If you move or rename that folder or file, set the directive again.

## Connector

A Synology File Station connector stores the address of DSM, a username, and a reference to a secret that holds the password.

- Use the address that you open DSM with, such as `https://nas.example.com:5001`. oboku does not support QuickConnect addresses.
- The account needs the File Station application privilege in DSM, and read access to the shared folders that hold your books.
- Use an account without 2-step verification: oboku cannot ask for its code.

## Session

oboku signs in to DSM with a connector when it first needs the NAS, and reuses that session for the next 15 minutes. After that, it signs in again. The library sync form signs in again each time it connects. If the NAS refuses the session, for example after a restart, oboku signs in again once when it downloads a book, connects the library sync form, or opens your NAS to add a book.

In the list of connectors on **Integrations > Synology File Station**, a connector shows **Signed in** while oboku keeps a session for it.

## CORS

Make sure you allow CORS otherwise the oboku client device will not be able to access it. A connector that uses [oboku's server as a proxy](#use-obokus-server-as-a-proxy) needs no CORS.

## Use oboku's server as a proxy

If your NAS refuses requests from the browser, check **Use oboku's server as a proxy** on the connector. Your browser then sends no request to your NAS.

oboku's server then signs in to your NAS, tests the connection, lists your NAS's folders when you add a book or choose the locations of a sync, and downloads your books from it and passes them on to you. The app keeps the session that the server opened, as it does without the setting, and sends it with each of these requests. The server only downloads a file whose size the NAS states, and stops at that size. These downloads count towards your [monthly download quota](/guides/opds-servers#monthly-download-quota) and towards the quota of all users. **Profile > Quotas** shows how much of each is used this month.

Without the setting, your browser downloads books from the NAS, and they do not count towards the quota.

## Servers on your local network

oboku's server connects to your NAS for syncs and downloads, and to test the connection and list your folders when it is the connector's proxy. It only reaches servers on the public internet unless its instance allows private networks. A server on the machine oboku runs on counts as private too. On a self-hosted instance, an admin can allow your server, or private networks as a whole, from the [admin panel](/self-hosting/admin#private-networks) to use a server on your local network or on that machine.

## Self Signed certificate

If you use self signed certificate, make sure to open your NAS address at least once on your oboku client device. You also need to configure your connector to allow self-signed certificate.
