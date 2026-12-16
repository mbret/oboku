---
title: "Synology Drive"
---

We fully support it and its implementation is similar to how Google Drive or Dropbox works.

## Sync behavior

A Synology Drive library sync covers either **Everything** or the folders and files that you pick.

- **Everything** covers each folder and file at the top of **My Drive**, and each team folder. Each sync lists them again, so it also takes what you add later. If your Synology Drive has no team folders feature, Everything covers **My Drive** only. If the NAS answers with an error when oboku lists your team folders, that sync covers **My Drive** only and takes no shelf out of the sync.
- To pick folders and files, select **Pick folders and files**. oboku signs in with the connector first. Then the picker shows **My Drive** and, if you have team folders, **Team Folders**. You cannot pick **My Drive** or **Team Folders** as a whole: pick the folders and files in them.
- A folder that you pick comes with everything inside it. If you pick a folder and also an item inside it, the sync ignores the second pick: the item comes with the folder.
- To remove picks, tick them in the tree below the picker, then select the delete button. A pick that Synology Drive no longer finds, such as a deleted folder, stays in the tree as **Not found**, so you can remove it.
- While **Everything** is checked, the sync ignores your picks but keeps them. Uncheck it to sync only your picks again.

Below the picker, the form shows a tree of what the sync covers, as your library will hold it:

- To see the tree, select **Connect** in its frame. **Pick folders and files** connects too. While oboku remembers your master password, the form connects on its own. If the NAS ends the session, for example after a restart, **Connect** shows again.
- In the tree and in the picker, an open folder loads its content again when you come back to oboku's tab, and every minute. It then shows the changes that you made on the NAS. If that load fails, the folder keeps the content that it shows. If a folder fails to load when you open it, oboku shows an error.
- Each pick is at the top of the tree. A pick inside another pick shows only inside it. A folder at the top of the tree becomes a shelf, and the books of the folders inside it join it.
- With Everything, the tree shows **My Drive** and, if you have team folders, **Team Folders**, marked **Not a shelf** with a lock. Your library does not hold them, and you cannot change that. Each folder at the top of them becomes a shelf, as if you picked it.
- To make the folders inside a picked folder the shelves, mark the picked folder as **Not a shelf**. Select the directives button next to its name, then set **Shelf** to **Not a shelf**. See the [`not-shelf` directive](/guides/directives#not-shelf).
- The directives button next to each folder and file also sets its other [directives](/guides/directives#set-directives-without-renaming), such as **Ignore**. You do not need to rename a folder or a file for oboku.
- The [directives](/guides/directives) in the names of your folders and files apply too. The tree shows the folders that become shelves, those that are not, and the items that are ignored. A lock marks what the tree view cannot change: what a name sets, and **My Drive** and **Team Folders**, which are never shelves.

## Session

oboku signs in to DSM with a connector when it first needs the NAS, and reuses that session for the next 15 minutes. After that, it signs in again. The library sync form signs in again each time it connects. If the NAS refuses the session, for example after a restart, oboku signs in again once when it downloads a book, connects the library sync form, or opens your NAS to add a book.

In the list of connectors on **Integrations > Synology Drive**, a connector shows **Signed in** while oboku keeps a session for it.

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
