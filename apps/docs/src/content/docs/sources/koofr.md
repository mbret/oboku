---
title: "Koofr"
---

oboku reads your books from [Koofr](https://koofr.eu) through Koofr's API. When you read a book, your browser downloads it straight from Koofr, so it does not count towards your [monthly download quota](/guides/opds-servers#monthly-download-quota).

## Create an app password

oboku signs in with the email of your Koofr account and an app password, not with your Koofr password.

1. In Koofr, open **Preferences > Password**.
2. Under **App passwords**, enter a name such as `oboku`, then select **Generate**.
3. Copy the password. Koofr shows it only once.

To stop oboku's access to your Koofr account, delete the app password in Koofr.

## Add a connector

1. Open **Integrations > Koofr**, then select **Add a connector**.
2. In **Email**, enter the email of your Koofr account.
3. Save the app password as a [secret](/guides/secrets), then select it in **App password secret**.

The form tests the connection while you fill it in.

## Add books

When you add a book from Koofr, pick a connector, then browse your places and their folders. An open folder loads its content again when you come back to oboku's tab, and every minute. A place is a storage space of your Koofr account: your own storage, a device you connected to Koofr, or a folder that someone shared with you.

## Connect for OPDS servers

Your [OPDS servers](/guides/opds-servers) can serve the books of a Koofr connector once you connect it: oboku's server then keeps the connector's app password and downloads the books from Koofr itself. See [Connect a connector](/guides/connectors#connect-a-connector) for how, and [Passwords kept by oboku's server](/guides/secrets#passwords-kept-by-obokus-server) for what the server keeps.

- The books that reading apps download through oboku's server count towards your [monthly download quota](/guides/opds-servers#monthly-download-quota).
- If you delete the app password in Koofr, Koofr refuses it. oboku's server then forgets it the next time a reading app downloads one of the connector's books. To serve the books again, save a new app password in the connector's secret, then connect the connector again.

## Sync behavior

A Koofr library sync covers either **Everything** or the folders and files that you pick. One library sync is enough for a Koofr account: to change what it covers, edit it instead of creating another one.

- **Everything** covers every place of your account. Each sync lists your places and their content again, so it also takes what you add later.
- To pick folders and files, select **Pick folders and files**. oboku signs in with the connector first, then the picker shows your places and their folders. A folder that you pick comes with everything inside it.
- To remove picks, tick them in the tree below the picker, then select the delete button. A pick that you deleted in Koofr stays in the tree, so you can remove it too.
- While **Everything** is checked, the sync ignores your picks but keeps them. Uncheck it to sync only your picks again.

To keep a sync from running forever, oboku stops listing your Koofr files after 10 minutes. The sync then fails and does not change your library.

Below the picker, the form shows a tree of what the sync covers, as your library will hold it:

- To see the tree, select **Connect** in its frame. **Pick folders and files** connects too. While oboku remembers your app password, the form connects on its own.
- In the tree and in the picker, an open folder loads its content again when you come back to oboku's tab, and every minute. It then shows the changes that you made in Koofr. If that load fails, the folder keeps the content that it shows. If a folder fails to load when you open it, oboku shows an error.
- Each pick stays under the folders that lead to it from its place. If you pick `Books/Sci-Fi`, the tree shows `Koofr`, then `Books`, then `Sci-Fi`.
- A folder at the top of the tree becomes a shelf, and the books of the folders inside it join it. Since each pick stays under its place, the place is the shelf: if you pick `Books/Sci-Fi`, `Koofr` becomes the shelf and `Sci-Fi` is a folder inside it. With Everything, each place is a shelf too.
- To make the folders inside a folder the shelves, mark that folder and each folder above it, such as its place, as **Not a shelf**. Select the directives button next to its name, then set **Shelf** to **Not a shelf**. For example, mark `Koofr` and `Books` to get one shelf per folder in `Books`. See the [`not-shelf` directive](/guides/directives#not-shelf).
- The directives button next to each folder and file also sets its other [directives](/guides/directives#set-directives-without-renaming), such as **Ignore**. You do not need to rename a folder or a file for oboku.
- The [directives](/guides/directives) in the names of your folders and files apply too. The tree shows the folders that become shelves, those that are not, and the items that are ignored. A lock marks what a name sets, which the tree view cannot change.

## Book identity

oboku identifies a Koofr book by its place and its path. It also keeps the MD5 of the book's file, which Koofr computes from the file's content.

If you move or rename a file in Koofr, the next library sync of its connector finds its book by that MD5. The book keeps its reading progress, tags and shelves. It joins the shelves of its new folders, and stays in those of its old ones. A move to another place of the same Koofr account works too.

If several new files have the same content, such as two copies of one file, the book goes to the one with the name of its old file, without its [directives](/guides/directives). The same rule applies when several books whose file is gone have the same content.

A library sync creates a new book instead when:

- in the case above, no single new file has the name of the old file;
- you also changed the content of the file;
- no library sync read the file's MD5 before the move, such as for a book that you added by hand and that no library sync covers.

A folder has no MD5. If you move a folder that is a shelf, the next sync makes a new shelf of it.

## Koofr through WebDAV

Koofr also has a WebDAV server, at `https://app.koofr.net/dav/Koofr`. It refuses requests from the browser. A [WebDAV](/sources/webdav) connector to Koofr needs oboku's server as a proxy, so the books it downloads count towards your monthly download quota. The Koofr source needs no proxy. A WebDAV connector that you already use with Koofr keeps working.
