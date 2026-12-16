---
title: "Dropbox"
---

Dropbox is fully supported and works similarly to Google Drive or Microsoft OneDrive.

## Sync behavior

A Dropbox library sync covers either **Everything** or the folders and files that you pick. One library sync is enough for a Dropbox account: to change what it covers, edit it instead of creating another one.

- **Everything** covers each folder and file at the top of your Dropbox. Each sync lists them again, so it also takes what you add later.
- To pick folders and files, select **Pick folders and files**. oboku signs in to Dropbox first, then the picker shows the folders and files at the top of your Dropbox.
- A folder that you pick comes with everything inside it. If you pick a folder and also an item inside it, the sync ignores the second pick: the item comes with the folder.
- To remove picks, tick them in the tree below the picker, then select the delete button. A pick that Dropbox no longer finds, such as a deleted folder, stays in the tree as **Not found**, so you can remove it.
- While **Everything** is checked, the sync ignores your picks but keeps them. Uncheck it to sync only your picks again.

Below the picker, the form shows a tree of what the sync covers, as your library will hold it:

- To see the tree, select **Connect** in its frame. **Pick folders and files** connects too. While your Dropbox sign-in stays valid, the form connects on its own.
- Each pick is at the top of the tree. A pick inside another pick shows only inside it. A folder at the top of the tree becomes a shelf, and the books of the folders inside it join it. With Everything, each folder at the top of your Dropbox becomes a shelf.
- To make the folders inside a picked folder the shelves, mark the picked folder as **Not a shelf**. Select the directives button next to its name, then set **Shelf** to **Not a shelf**. See the [`not-shelf` directive](/guides/directives#not-shelf).
- The directives button next to each folder and file also sets its other [directives](/guides/directives#set-directives-without-renaming), such as **Ignore**. You do not need to rename a folder or a file for oboku.
- The [directives](/guides/directives) in the names of your folders and files apply too. The tree shows the folders that become shelves, those that are not, and the items that are ignored. A lock marks what a name sets, which the tree view cannot change.

## Add books

When you add a book from Dropbox, oboku signs in to Dropbox, then shows the folders and files at the top of your Dropbox. Open the folders, tick the book files, then select **Add**. The tree shows only the files that oboku can read.

## Sync Reconciliation

Because Dropbox uses unique ID, moving files around is usually completely safe and oboku will never create duplicates. There is nothing specific you should be careful with.
