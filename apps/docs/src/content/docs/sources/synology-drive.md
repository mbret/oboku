---
title: "Synology Drive"
---

We fully support it and its implementation is similar to how Google Drive or Dropbox works.

## Sync behavior

A Synology Drive library sync covers either **Everything** or the folders and files that you pick.

- **Everything** covers each folder and file at the top of **My Drive**, and each team folder. Each sync lists them again, so it also takes what you add later. If your Synology Drive has no team folders feature, Everything covers **My Drive** only.
- To pick folders and files, select **Pick folders and files**. You cannot pick **My Drive** or **Team Folders** as a whole: pick the folders and files in them.
- A folder that you pick comes with everything inside it. If you pick a folder and also an item inside it, the sync ignores the second pick: the item comes with the folder.
- To remove picks, tick them in the tree below the picker, then select the delete button. A pick that Synology Drive no longer finds, such as a deleted folder, stays in the tree as **Not found**, so you can remove it.
- While **Everything** is checked, the sync ignores your picks but keeps them. Uncheck it to sync only your picks again.

Below the picker, the form shows a tree of what the sync covers, as your library will hold it:

- Each pick is at the top of the tree. A pick inside another pick shows only inside it. A folder at the top of the tree becomes a shelf, and the books of the folders inside it join it.
- With Everything, each folder at the top of **My Drive** and of **Team Folders** becomes a shelf. **My Drive** and **Team Folders** never become shelves.
- To make the folders inside a picked folder the shelves, mark the picked folder as **Not a shelf**. Select the directives button next to its name, then set **Shelf** to **Not a shelf**. See the [`not-shelf` directive](/guides/directives#not-shelf).
- The directives button next to each folder and file also sets its other [directives](/guides/directives#set-directives-without-renaming), such as **Ignore**. You do not need to rename a folder or a file for oboku.
- The [directives](/guides/directives) in the names of your folders and files apply too. The tree view cannot change them.

## CORS

Make sure you allow CORS otherwise the oboku client device will not be able to access it. A connector that uses [oboku's server as a proxy](#use-obokus-server-as-a-proxy) needs no CORS.

## Use oboku's server as a proxy

If your NAS refuses requests from the browser, check **Use oboku's server as a proxy** on the connector. oboku's server then reaches your NAS for you. It cannot download a file whose size the NAS does not state. The books that it downloads count towards your [monthly download quota](/guides/opds-servers#monthly-download-quota) and towards the quota of all users. **Profile > Quotas** shows how much of each is used this month.

Without the setting, your browser downloads books from the NAS, and they do not count towards the quota.

## Servers on your local network

oboku's server reaches your NAS for syncs, and for every request when the connector uses it as a proxy. It only reaches servers on the public internet unless its instance allows private networks, and the machine that runs oboku counts as private too. On a self-hosted instance, an admin can allow your server, or private networks as a whole, from the [admin panel](/self-hosting/admin#private-networks).

## Self Signed certificate

If you use self signed certificate, make sure to open your NAS address at least once on your oboku client device. You also need to configure your connector to allow self-signed certificate.
