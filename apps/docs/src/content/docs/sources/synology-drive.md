---
title: "Synology Drive"
---

We fully support it and its implementation is similar to how Google Drive or Dropbox works.

## Sync behavior

A Synology Drive library sync covers the folders and files that you pick.

- To pick folders and files, select **Pick folders and files**. oboku signs in with the connector first. Then the picker shows **My Drive** and, if you have team folders, **Team Folders**. You cannot pick **My Drive** or **Team Folders** as a whole: pick the folders and files in them.
- A folder that you pick comes with everything inside it. If you pick a folder and also an item inside it, the sync ignores the second pick: the item comes with the folder.
- To remove picks, tick them in the tree below the picker, then select the delete button. A pick that Synology Drive no longer finds, such as a deleted folder, stays in the tree as **Not found**, so you can remove it.

Below the picker, the form shows a tree of what the sync covers, as your library will hold it:

- To see the tree, select **Connect** in its frame. **Pick folders and files** connects too. While oboku remembers your master password, the form connects on its own. If the NAS ends the session, for example after a restart, **Connect** shows again.
- Each pick is at the top of the tree. A pick inside another pick shows only inside it. A folder at the top of the tree becomes a shelf, and the books of the folders inside it join it.
- To make the folders inside a picked folder the shelves, mark the picked folder as **Not a shelf**. Select the directives button next to its name, then set **Shelf** to **Not a shelf**. See the [`not-shelf` directive](/guides/directives#not-shelf).
- The directives button next to each folder and file also sets its other [directives](/guides/directives#set-directives-without-renaming), such as **Ignore**. You do not need to rename a folder or a file for oboku.
- The [directives](/guides/directives) in the names of your folders and files apply too. The tree shows the folders that become shelves, those that are not, and the items that are ignored. A lock marks what a name sets, which the tree view cannot change.

## CORS

Make sure you allow CORS otherwise the oboku client device will not be able to access it.

## Use oboku's server as a proxy

If your NAS refuses requests from the browser, check **Use oboku's server as a proxy** on the connector. The connection test then signs in to your NAS from oboku's server.

The setting does not replace [CORS](#cors). Your browser still lists your folders and downloads the books you read from the NAS, so these requests still need the CORS answers above.

## Servers on your local network

oboku's server connects to your NAS for syncs and downloads, and for the connection test when it is the connector's proxy. It only reaches servers on the public internet unless its instance allows private networks. A server on the machine oboku runs on counts as private too. On a self-hosted instance, an admin can allow your server, or private networks as a whole, from the [admin panel](/self-hosting/admin#private-networks) to use a server on your local network or on that machine.

## Self Signed certificate

If you use self signed certificate, make sure to open your NAS address at least once on your oboku client device. You also need to configure your connector to allow self-signed certificate.
