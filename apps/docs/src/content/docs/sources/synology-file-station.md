---
title: "Synology File Station"
---

The Synology File Station source reads the shared folders of a Synology NAS through File Station, the file manager of DSM. It needs no extra package on the NAS and signs in with a DSM account.

## Prefer Synology Drive when you can

If your NAS runs the Synology Drive Server package, use the [Synology Drive](/sources/synology-drive) source instead. Synology Drive gives each file an id that stays the same when you move or rename the file, so a book always keeps its file.

With File Station, a book can lose its file when you move or rename the file: see [Book identity](#book-identity). Use File Station when you cannot or do not want to install Synology Drive Server.

## Book identity

If you move or rename a file on the NAS, the next library sync of its connector keeps its book, with its reading progress, tags and shelves. The book joins the shelves of its new folders, and stays in those of its old ones.

A library sync creates a new book instead when:

- the file got a new last-modified date in the move. A copy, or a download followed by an upload, usually gives one;
- several files have the same size, date and extension, such as two copies of one file, and oboku cannot tell by its name which one is the old file;
- no library sync covered the file before the move, such as for a book that you added by hand.

In a rare case, a library sync gives a book the wrong file: you delete a book's file, and an unrelated new file with the same size, date and extension appears in the same sync. The new file then gets the old book's reading progress, highlights and tags.

If you move a folder that is a shelf, the next sync makes a new shelf of it. If you move or rename a folder or a file that a library sync picks, the sync fails until you pick it again in the library sync. A library sync of Everything does not fail: it lists the shared folders again.

## Sync behavior

A Synology File Station library sync covers either **Everything** or the folders and files that you pick.

- **Everything** covers each shared folder that the account can read. Each sync lists them again, so it also takes what you add later, such as a new shared folder.
- To pick folders and files, select **Pick folders and files**. You can pick a whole shared folder.
- A folder that you pick comes with everything inside it. If you pick a folder and also an item inside it, the sync ignores the second pick: the item comes with the folder.
- The picker and the sync leave out the folders that DSM keeps for itself: `#recycle` and the folders whose name starts with `@`, such as `@eaDir`.
- To remove picks, tick them in the tree below the picker, then select the delete button. A pick that File Station no longer finds, such as a folder that you moved, stays in the tree as **Not found**, so you can remove it and pick the folder again.
- While **Everything** is checked, the sync ignores your picks but keeps them. Uncheck it to sync only your picks again.

Below the picker, the form shows a tree of what the sync covers, as your library will hold it:

- Each pick is at the top of the tree. A pick inside another pick shows only inside it. A folder at the top of the tree becomes a shelf, and the books of the folders inside it join it.
- With Everything, each shared folder becomes a shelf.
- To make the folders inside a picked folder the shelves, mark the picked folder as **Not a shelf**. Select the directives button next to its name, then set **Shelf** to **Not a shelf**. See the [`not-shelf` directive](/guides/directives#not-shelf).
- The directives button next to each folder and file also sets its other [directives](/guides/directives#set-directives-without-renaming), such as **Ignore**. You do not need to rename a folder or a file for oboku.
- The [directives](/guides/directives) in the names of your folders and files apply too. The tree view cannot change them.

If you move or rename a folder or a file, set the directives that you set on it in the tree again.

## Connector

A Synology File Station connector stores the address of DSM, a username, and a reference to a secret that holds the password.

- Use the address that you open DSM with, such as `https://nas.example.com:5001`. oboku does not support QuickConnect addresses.
- The account needs the File Station application privilege in DSM, and read access to the shared folders that hold your books.
- Use an account without 2-step verification: oboku cannot ask for its code.

## CORS

Make sure you allow CORS otherwise the oboku client device will not be able to access it. A connector that uses [oboku's server as a proxy](#use-obokus-server-as-a-proxy) needs no CORS.

## Use oboku's server as a proxy

If your NAS refuses requests from the browser, check **Use oboku's server as a proxy** on the connector. oboku's server then reaches your NAS for you. It cannot download a file whose size the NAS does not state. The books that it downloads count towards your [monthly download quota](/guides/opds-servers#monthly-download-quota) and towards the quota of all users. **Profile > Quotas** shows how much of each is used this month.

Without the setting, your browser downloads books from the NAS, and they do not count towards the quota.

## Servers on your local network

oboku's server reaches your NAS for syncs, and for every request when the connector uses it as a proxy. It only reaches servers on the public internet unless its instance allows private networks, and the machine that runs oboku counts as private too. On a self-hosted instance, an admin can allow your server, or private networks as a whole, from the [admin panel](/self-hosting/admin#private-networks).

## Self Signed certificate

If you use self signed certificate, make sure to open your NAS address at least once on your oboku client device. You also need to configure your connector to allow self-signed certificate.
