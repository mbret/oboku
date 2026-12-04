---
title: "WebDAV"
---

Oboku lets you use WebDAV server to synchronize your books but you need to make sure your WebDAV server is configured in a way that works.

## CORS

Your server needs to returns a valid CORS. You cannot use a wildcard `*` because oboku needs to sends credentials. This means you will have to specify the origin. If you use the cloud version, you can use https://app.oboku.me. If you use the self host version, use whatever host / ip you use.

## OPTIONS

Your browser will not sends the credentials for a preflight request (see [https://fetch.spec.whatwg.org/#http-cors-protocol](https://fetch.spec.whatwg.org/#http-cors-protocol)). This means your server must returns a valid HTTP status when responding to OPTIONS requests. This is a common issue with synology WebDAV server which requires authentication even for OPTIONS requests.

You can configure a reverse proxy in front of your WebDAV server and intercept OPTIONS requests to return a 200 status

## Use oboku's server as a proxy

Some WebDAV servers refuse requests from the browser, and you cannot change their CORS or OPTIONS answers. Koofr's WebDAV server (`https://app.koofr.net/dav/Koofr`) is one of them, but the [Koofr](/sources/koofr) source needs no proxy. For other such servers, check **Use oboku's server as a proxy** on the connector.

oboku's server then lists the WebDAV server's folders when you add a book or test the connection, and downloads your books from it and passes them on to you as the server sends them. It only downloads a file whose size the WebDAV server states, and stops at that size. These downloads count towards your [monthly download quota](/guides/opds-servers#monthly-download-quota) and towards the quota of all users. **Profile > Quotas** shows how much of each is used this month.

Without the setting, your browser downloads books from the WebDAV server, and they do not count towards the quota.

## Servers on your local network

oboku's server connects to your WebDAV server for syncs and downloads, and to list your folders when it is the connector's proxy. It only reaches servers on the public internet unless its instance allows private networks. A server on the machine oboku runs on counts as private too. On a self-hosted instance, an admin can allow your server, or private networks as a whole, from the [admin panel](/self-hosting/admin#private-networks) to use a server on your local network or on that machine.

## Connect for OPDS servers

Your [OPDS servers](/guides/opds-servers) can serve the books of a WebDAV connector once you connect it: oboku's server then keeps the connector's password and downloads the books itself. See [Connect a connector](/guides/connectors#connect-a-connector) for how, and [Passwords kept by oboku's server](/guides/secrets#passwords-kept-by-obokus-server) for what the server keeps.

- oboku's server signs in to your WebDAV server when you connect, so the rules of [Servers on your local network](#servers-on-your-local-network) apply. On the cloud version, your server must be reachable from the internet.
- The password often opens your whole server. If your server allows it, connect with an account that can only read your books, or with an app password.

## Sync behavior

When you sync you can provide a directory as "root" or leave it empty for `/` path. This directory is from where the sync begins and therefore all sub folders will start being detected as collection.

## Book identity

oboku identifies a WebDAV book by its connector and its path. It also keeps the size and the last-modified date of the book's file. A WebDAV server gives no fingerprint of a file's content, so oboku uses these two instead.

If you move or rename a file on the server, the next library sync of its connector finds its book: a new file with the same size, date and extension, while the server no longer has the old path. The book keeps its reading progress, tags and collections. It joins the collections of its new folders, and stays in those of its old ones.

If several new files match, such as two copies of one file, the book goes to the one with the name of its old file, without its [directives](/guides/directives). The same rule applies when several books whose file is gone match.

A library sync creates a new book instead when:

- in the case above, no single new file has the name of the old file;
- your server does not state the file's size or last-modified date;
- the file got a new date in the move. A copy, or a download followed by an upload, usually gives one;
- no library sync read the file's size and date before the move, such as for a book that you added by hand and that no library sync covers.

In a rare case, a library sync gives a book the wrong file: you delete a book's file, and an unrelated new file with the same size, date and extension appears in the same sync. The new file then gets the old book's reading progress, highlights and tags.

If you move a folder that is a collection, the next sync makes a new collection of it.
