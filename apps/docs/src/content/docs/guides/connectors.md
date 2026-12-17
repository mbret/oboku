---
title: "Connectors"
---

A connector is a saved login to a server: your username, your password and, when the source needs it, the address of the server. You create it once, then reuse it each time you add a book or a [library sync](/guides/library-syncs) from that server. WebDAV, Koofr, Synology Drive, Synology File Station, OPDS catalogs and [Server files](/sources/server-files-self-host) use connectors.

The address and the username are not encrypted. The password is a [secret](/guides/secrets), which only you can decrypt.

Each book that you add through a connector keeps a reference to that connector, and oboku downloads the book with it. A library sync reads its source through its connector too. See [Library syncs, connectors and books](/guides/library-syncs#library-syncs-connectors-and-books).

A connector's URL is the full address of its server, starting with `http://` or `https://`, such as `https://nas.local:5006/dav`.

## Connect a connector

Connecting a connector lets oboku's server keep its password, so that your [OPDS servers](/guides/opds-servers) can serve its books without your browser. You can connect WebDAV and Koofr connectors.

The connection is optional, and it is your decision for each connector. Without it, the password stays a [secret](/guides/secrets) that only you can decrypt.

### What it changes

When you connect a connector, oboku's server keeps its password, and the server can read it. See [Passwords kept by oboku's server](/guides/secrets#passwords-kept-by-obokus-server) for what the server keeps and when it stops using it.

### Connect

1. Open **Integrations > WebDAV** or **Integrations > Koofr**, then select the connector.
2. Under **Connection**, tap **Connect**.
3. Read what oboku's server will keep, then tap **Connect**.
4. Enter your master password.

### Disconnect

Tap **Disconnect this connector** in the connector's danger zone, then confirm. oboku's server forgets the password, and the connector stays in your settings.

## Delete a connector

:::caution
Keep a connector while your library holds books from it. oboku has no way yet to give these books another connector.
:::

To delete a connector, open it from its source in **Integrations**, then tap **Delete this connector** in its danger zone. When you delete a connector:

- You can no longer download the books that you added through it, by hand or with a library sync. They stay in your library, and the ones already downloaded on a device stay readable there.
- Its library syncs fail.
- A new connector to the same server does not repair these books. oboku counts the files of a new connector as new, so a library sync with it adds each file again as a new book.

To change your server address, username or password, edit the connector instead. Its books and library syncs then use the new values.

Deleting a connector disconnects it too, but oboku's server can keep the password until a reading app browses one of your OPDS catalogs or you open a WebDAV or Koofr connector in oboku. To make the server forget it at once, disconnect the connector before you delete it.
