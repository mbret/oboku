---
title: "Connectors"
---

Connectors are a group of settings that can be created and reused for a given source. This allows you to store your webdav or synology credentials and be able to re-use them later for example.

Unlike secrets, they are not encrypted. They are generally used for username, urls, etc.

A connector's URL is the full address of its server, starting with `http://` or `https://`, such as `https://nas.local:5006/dav`.

## Connect a connector

Connecting a connector lets oboku's server keep its password, so that your [OPDS servers](/guides/opds-servers) can serve its books without your browser. You can connect WebDAV and Koofr connectors.

The connection is optional, and it is your decision for each connector. Without it, the password stays a [secret](/guides/secrets) that only you can decrypt.

### What it changes

When you connect a connector, oboku decrypts its password once and sends it to oboku's server, which keeps a copy of the connector with it and uses the password only while the connector still matches that copy. See [Passwords kept by oboku's server](/guides/secrets#passwords-kept-by-obokus-server) for what the server keeps and when it stops using it.

### Connect

1. Open **Integrations > WebDAV** or **Integrations > Koofr**, then select the connector.
2. Under **Connection**, tap **Connect**.
3. Read what oboku's server will keep, then tap **Connect**.
4. Enter your master password.

oboku's server signs in to the connector's server with the password first, and keeps nothing if it cannot. The screen then shows **Connected** and when you connected it.

Connecting waits until your latest edits to the connector and its password reach oboku's server. If they do not reach it in time, for example while you are offline, try again later.

If you edited the connector or its password since you connected it, the screen says so, and offers **Connect again**. On a WebDAV connector, turning **Use oboku's server as a proxy** on or off does not change the connection.

In the list of connectors on **Integrations > WebDAV** and **Integrations > Koofr**, a connected connector shows **Connected**. If you edited the connector or its password after you connected it, the connector shows **Changed**.

### Disconnect

Tap **Disconnect this connector** in the connector's danger zone, then confirm. oboku's server forgets the password, and the connector stays in your settings.

Deleting a connector disconnects it too. If oboku cannot reach its server at that moment, the server can keep the password until the deletion has synced and a reading app browses the books or shelves of one of your OPDS catalogs, or you open a WebDAV or Koofr connector in oboku. To be sure, disconnect before you delete.
