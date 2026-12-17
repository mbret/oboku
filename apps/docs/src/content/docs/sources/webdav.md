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

oboku's server then reaches the WebDAV server for you. It cannot download a file whose size the WebDAV server does not state. The books that it downloads count towards your [monthly download quota](/guides/opds-servers#monthly-download-quota) and towards the quota of all users. **Profile > Quotas** shows how much of each is used this month.

Without the setting, your browser downloads books from the WebDAV server, and they do not count towards the quota.

## Servers on your local network

oboku's server reaches your WebDAV server for syncs, and for every request when the connector uses it as a proxy. It only reaches servers on the public internet unless its instance allows private networks, and the machine that runs oboku counts as private too. On a self-hosted instance, an admin can allow your server, or private networks as a whole, from the [admin panel](/self-hosting/admin#private-networks).

## Connect for OPDS servers

Your [OPDS servers](/guides/opds-servers) can serve the books of a WebDAV connector once you connect it: oboku's server then keeps the connector's password and downloads the books itself. See [Connect a connector](/guides/connectors#connect-a-connector) for how, and [Passwords kept by oboku's server](/guides/secrets#passwords-kept-by-obokus-server) for what the server keeps.

- oboku's server must reach your WebDAV server: see [Servers on your local network](#servers-on-your-local-network). On the cloud version, your server must be reachable from the internet.
- The password often opens your whole server. If your server allows it, connect with an account that can only read your books, or with an app password.

## Sync behavior

A WebDAV library sync covers either **Everything**, which is each folder and file at the address of the connector, or the folders and files that you pick. Each sync lists them again, so it also takes what you add later.

- A folder that you pick comes with everything inside it.
- A picked folder becomes a shelf, and the books of the folders inside it join it. With Everything, each folder at the address of the connector becomes a shelf. To make the folders inside a picked folder the shelves instead, give the picked folder the [`not-shelf` directive](/guides/directives#not-shelf).
- You can set the [directives](/guides/directives#set-directives-without-renaming) of each folder and file in the form, without renaming them. If you move or rename a folder or a file, set its directives again.

A WebDAV library sync that you created before picks now picks the directory that you typed, with the `not-shelf` directive, so its shelves stay the folders inside it. One with no directory covers Everything.

## Book identity

If you move or rename a file on the server, the next library sync of its connector keeps its book, with its reading progress, tags and shelves. The book joins the shelves of its new folders, and stays in those of its old ones.

A library sync creates a new book instead when:

- your server does not state the file's size or last-modified date;
- the file got a new last-modified date in the move. A copy, or a download followed by an upload, usually gives one;
- several files have the same size, date and extension, such as two copies of one file, and oboku cannot tell by its name which one is the old file;
- no library sync covered the file before the move, such as for a book that you added by hand.

In a rare case, a library sync gives a book the wrong file: you delete a book's file, and an unrelated new file with the same size, date and extension appears in the same sync. The new file then gets the old book's reading progress, highlights and tags.

If you move a folder that is a shelf, the next sync makes a new shelf of it. If you move or rename a folder or a file that a library sync picks, the sync fails until you pick it again. A library sync of Everything takes the new path.
