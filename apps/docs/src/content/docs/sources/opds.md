---
title: "OPDS"
---

oboku can sync the free books of an OPDS catalog, the protocol that self-hosted library servers such as Komga, Calibre-Web and Kavita share. A sync reads one feed of the catalog and creates books and collections from it, like the other sources.

To let reading apps browse your oboku library through OPDS instead, see [OPDS Servers](/guides/opds-servers).

## What is supported

- OPDS 1 catalogs, whose feeds are Atom XML. OPDS 2 catalogs (JSON) are not supported yet.
- Free books only: the ones the catalog offers to download as a whole, without buying, borrowing or subscribing. Samples are skipped too.
- The formats oboku can read, going by the type the catalog gives each file. When a book comes in several formats, oboku takes the first one it can read.
- Reading only: oboku never uploads books to the catalog or deletes them from it.
- Like with other sources, books get their metadata and cover from their file.

## Connector

An OPDS library sync needs a connector, which holds:

- **URL**: the address of your catalog server, starting with `http://` or `https://`.
- **Username** and **password**: your login on the catalog, the password kept in a [secret](/guides/secrets). oboku sends them with HTTP Basic authentication, and only with requests to the connector's address: its scheme, host and port. A catalog decides where its links and redirects lead, and Basic authentication does not encrypt the password, so any server that receives it can read it. Limiting it to the connector's address keeps it from a CDN, a mirror, or any other host a catalog links to. If your server redirects `http://` to `https://`, enter its `https://` address.
- **Allow self-signed certificate**: for a server using a self-signed certificate. oboku accepts it from the connector's address only. Since books download from your browser, open your server's address once in it to trust the certificate as well.
- **Use oboku's server as a proxy**: for a catalog that refuses downloads from the browser. See [Use oboku's server as a proxy](#use-obokus-server-as-a-proxy).

Kavita does not ask OPDS readers to log in: the OPDS URL it gives you carries your key. Enter your username and any password.

## Which feed to sync

A library sync reads the feed whose URL you enter, which has to be on the connector's server. oboku follows it down: each entry leading to another feed becomes a folder of what that feed holds, so the sections of the feed you enter become collections. In a feed listing series, each series becomes a collection. A feed listed in several sections, like a series in two collections, shows up in each. oboku does not follow the links that lead back up the catalog, to searches, to related feeds, or to sorted and filtered views of the same books.

Enter a list such as the catalog's series rather than its root, or entries like "Recently added" become collections. Lists that change on their own, like Komga's "Keep reading", make poor collections too: a book stays in a collection after its feed stops listing it. For instance:

- **Komga**: all series at `https://komga.example.com/opds/v1.2/series`, or `/opds/v1.2/libraries`, `/opds/v1.2/collections` and `/opds/v1.2/readlists` on the same server. The catalog's root is `/opds/v1.2/catalog`.
- **Calibre-Web**: all series at `https://calibre-web.example.com/opds/series/letter/00`, or the shelves at `/opds/shelfindex`. `/opds/series` lists letters, which would become the collections. The catalog's root is `/opds`.
- **Kavita**: start from the OPDS URL your user settings give you, and follow the catalog to the list you want.

To find a feed, open the catalog in an OPDS reader, or its root in your browser, which shows the XML, and follow the entries to the list you want.

oboku reads every page of a feed. To keep a sync from running forever, it stops ten feeds down from the one you enter, and after reading 5,000 pages or 200,000 entries, or after 30 minutes. A sync that stops early keeps what it read.

## CORS

Books download from your browser, straight from the catalog, so the catalog has to allow it, unless the connector [uses oboku's server as a proxy](#use-obokus-server-as-a-proxy). Its answers to file downloads, redirects included, must:

- allow oboku's origin in `Access-Control-Allow-Origin`: `https://app.oboku.me` on the cloud version, or the address you open oboku at when you self-host it,
- list `Authorization` in `Access-Control-Allow-Headers`, which a `*` does not cover,
- answer the `OPTIONS` preflight request without asking for credentials, since browsers never send them with it (see [https://fetch.spec.whatwg.org/#http-cors-protocol](https://fetch.spec.whatwg.org/#http-cors-protocol)).

Listing `Content-Disposition` in `Access-Control-Expose-Headers` as well lets oboku name the files the way the catalog does. Otherwise it names them after the book's title.

A host the catalog redirects a download to receives no credentials, and has to answer with `Access-Control-Allow-Origin: *`: after a redirect from one server to another, browsers send `Origin: null`.

Komga does all of this once its `komga.cors.allowed-origins` setting, or the `KOMGA_CORS_ALLOWED_ORIGINS` environment variable, lists oboku's origin. If your server has no CORS settings, you can put a reverse proxy in front of it to add these headers.

Feeds need none of this, since oboku's server fetches them.

## Use oboku's server as a proxy

Some catalogs refuse downloads from the browser, and you cannot change their CORS answers, for instance when their files are on another server. For such a catalog, check **Use oboku's server as a proxy** on the connector.

oboku's server then downloads your books from the catalog and passes them on to you as the catalog sends them, with the catalog's file names. It sends your password to the connector's address only, as it does for syncs. It only downloads a file whose size the catalog states, in its answer or in the feed, and stops at that size. These downloads count towards your [monthly download quota](/guides/opds-servers#monthly-download-quota) and towards the quota of all users. **Profile > Quotas** shows how much of each is used this month.

Without the setting, your browser downloads books from the catalog, and they do not count towards the quota.

## Servers on your local network

oboku's server connects to your catalog to read its feeds during syncs, to download books to read their metadata, and to download your books when it is the connector's proxy. It only reaches servers on the public internet unless its instance allows private networks. A server on the machine oboku runs on counts as private too. On a self-hosted instance, an admin can allow your server, or private networks as a whole, from the [admin panel](/self-hosting/admin#private-networks) to use a server on your local network or on that machine.

## Limitations

- oboku recognizes a book by the id the catalog gives its entry. A server that changes these ids, when it rebuilds or re-imports its library for instance, makes every book come back as a new one, without its reading progress.
- oboku recognizes a collection by the address of its feed. When that address changes, because your server moves or you get a new Kavita key for instance, the next sync creates new collections and leaves the old ones in place. The old collections become your own, and you can remove them.
- Each sync refreshes the metadata of the books whose entry has a new update date. A server that dates every entry with the current time makes every sync refresh every book.
- Kavita dates its entries with the time of the request and no time zone, which oboku ignores: a sync refreshes a Kavita book's metadata only when the book is new or has no cover.
- A sync that stops early, at one of the limits above, shows no warning in the app yet, and the books it did not reach are missing. A warning is tracked in [#899](https://github.com/mbret/oboku/issues/899).
- If a sync stops early, the collections that it did not reach [leave the library sync](/guides/collections#collections-that-leave-a-library-sync) until a sync reaches them again.
- oboku sends your password to the connector's address only. If a sync or a download reports a refused login although your password is right, check that the connector has the address your server uses in its links and redirects: `https://` rather than `http://`, or its public address rather than a local one.
- A catalog without a login cannot be synced yet.
- The catalog's own authors, ISBN, cover and summary are not used yet.
