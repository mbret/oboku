---
title: "KOReader Progress Sync"
---

oboku's reader can sync its reading position through a KOReader sync server, as KOReader, Readest and CrossPoint do. Start a book on your e-reader, then open it in oboku: it opens where you stopped. Read on in oboku, and your e-reader picks up from there the next time it syncs.

Any KOReader sync server works: oboku's own [KOReader sync server](/guides/koreader-sync-server), KOReader's public server, or one you host. A self-hosted oboku reaches a server on your own network only once its admin allows it, under [Private networks](/self-hosting/admin#private-networks).

## Turn it on

Open **Integrations > KOReader progress sync**. Enter the server, username and password your devices use, then tap **Turn on**.

When your devices use oboku's own server, the screen offers to fill in its address and your username: tap **Use it**, then enter the password you generated for your devices.

:::note
oboku signs in with the password, then keeps only the key KOReader sync clients derive from it, encrypted.
:::

## What syncs

- **As you read**, oboku sends your position to the server. Offline, it sends it once you are back online.
- **When you open a book**, it opens where the device that read it last left it.

When two devices read offline, the first one back online can win, even if the other one read later. On a server that does not date positions, the position furthest into the book wins.

The positions of EPUB books, PDFs and comic archives (CBZ, CBR and CBT) sync. Other books keep their position in oboku only.

Devices recognize a book only when they identify it the same way. oboku identifies a book by the content of its file, as KOReader does by default (the "binary" document matching method). Keep that method on your devices, and read the same copy of the file everywhere.

## If your password changes

If the server refuses your password, for example after you changed it, turn progress sync off, then on again with the new password. The positions that you read while the server refused it do not sync.

## Turn it off

**Integrations > KOReader progress sync > Turn off progress sync** stops oboku's reader syncing with the server. The reading positions already on the server stay there.
