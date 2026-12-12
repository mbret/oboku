---
title: "Synology Drive"
---

We fully support it and its implementation is similar to how Google Drive or Dropbox works.

## CORS

Make sure you allow CORS otherwise the oboku client device will not be able to access it, unless the connector [uses oboku's server as a proxy](#use-obokus-server-as-a-proxy).

## Use oboku's server as a proxy

Some NAS refuse requests from the browser, and you cannot change their CORS answers. For such a NAS, check **Use oboku's server as a proxy** on the connector.

oboku's server then signs in to your NAS and lists its folders when you add a book or choose the folders of a library sync, and signs in when you test the connection. It also downloads your books from the NAS and passes them on to you as the NAS sends them. It only downloads a file whose size the NAS states, and stops at that size. These downloads count towards your [monthly download quota](/guides/opds-servers#monthly-download-quota) and towards the quota of all users. **Profile > Quotas** shows how much of each is used this month.

Without the setting, your browser signs in to the NAS and downloads books from it, and they do not count towards the quota.

## Servers on your local network

oboku's server connects to your NAS for syncs and downloads, and to sign in and list your folders when it is the connector's proxy. It only reaches servers on the public internet unless its instance allows private networks. A server on the machine oboku runs on counts as private too. On a self-hosted instance, an admin can allow your server, or private networks as a whole, from the [admin panel](/self-hosting/admin#private-networks) to use a server on your local network or on that machine.

## Self Signed certificate

If you use self signed certificate, configure your connector to allow self-signed certificate. Unless the connector uses oboku's server as a proxy, your browser connects to the NAS too, so open your NAS address at least once on your oboku client device to trust the certificate as well.
