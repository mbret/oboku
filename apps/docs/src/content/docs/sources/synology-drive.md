---
title: "Synology Drive"
---

We fully support it and its implementation is similar to how Google Drive or Dropbox works.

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
