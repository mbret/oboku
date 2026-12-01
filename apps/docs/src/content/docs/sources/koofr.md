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

When you add a book from Koofr, pick a connector, then browse your places and their folders. A place is a storage space of your Koofr account: your own storage, a device you connected to Koofr, or a folder that someone shared with you.

## Sync behavior

A Koofr library sync covers one folder of your own Koofr storage and all its subfolders. In **Directory**, enter the folder's path, such as `Books`, or leave it empty to sync all of your storage. Each folder directly inside it becomes a collection, which also holds the books of its subfolders.

## Book identity

oboku identifies a Koofr book by its place and its path. If you move or rename a file in Koofr, oboku sees it as a new book.

## Koofr through WebDAV

Koofr also has a WebDAV server, at `https://app.koofr.net/dav/Koofr`. It refuses requests from the browser. A [WebDAV](/sources/webdav) connector to Koofr needs oboku's server as a proxy, so the books it downloads count towards your monthly download quota. The Koofr source needs no proxy. A WebDAV connector that you already use with Koofr keeps working.
