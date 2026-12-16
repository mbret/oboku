---
title: "Google Drive"
---

Google Drive is fully supported

## Sync behavior

A Google Drive library sync covers the folders and files that you pick in the Google Picker.

- A folder you pick does not add the files inside it, so pick those files too. On a computer, the picker selects many items at once.
- To pick folders and files, select **Pick folders and files**. oboku connects to Google Drive first. Your picks add to the earlier ones.
- To remove picks, tick them in the tree below the picker, then select the delete button.
- A pick that Google Drive does not give oboku shows as **Not found**, for example a file that you picked with another Google account. Select **Grant**, then pick the file again in the Google Picker. If the file no longer exists, remove the pick.

Below the picker, the form shows a tree of what the sync covers, as your library will hold it:

- To see the tree, select **Connect** in its frame. **Pick folders and files** connects too. oboku then gets access to Google Drive from your [Google account connection](/guides/google-account-connection), or from Google's sign-in window. The form then connects on its own until that access expires or you reload oboku.
- A pick shows inside its folder when you picked that folder too. The other picks are at the top of the tree. A folder at the top of the tree becomes a shelf, and the books of the folders inside it join it.
- To make the folders inside a picked folder the shelves, mark the picked folder as **Not a shelf**. Select the directives button next to its name, then set **Shelf** to **Not a shelf**. See the [`not-shelf` directive](/guides/directives#not-shelf).
- The directives button next to each folder and file also sets its other [directives](/guides/directives#set-directives-without-renaming), such as **Ignore**. You do not need to rename a folder or a file for oboku.
- The [directives](/guides/directives) in the names of your folders and files apply too. The tree shows the folders that become shelves, those that are not, and the items that are ignored. A lock marks what a name sets, which the tree view cannot change.

## Access to your files

oboku asks Google for access to the files you pick only, with the `drive.file` scope. To read the whole content of a folder, oboku would need the `drive` or `drive.readonly` scope. Google classes both as restricted: an app that uses them must pass Google's verification, and a security assessment when the files reach a server, as they do when oboku syncs. See [Choose Google Drive API scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth).

## Sync Reconciliation

Because Google Drive uses unique ID, moving files around is usually completely safe and oboku will never create duplicates. There is nothing specific you should be careful with.
