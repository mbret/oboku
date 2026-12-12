---
title: "Synology Drive"
---

We fully support it and its implementation is similar to how Google Drive or Dropbox works.

## CORS

Make sure you allow CORS otherwise the oboku client device will not be able to access it, unless the connector [uses oboku's server as a proxy](#use-obokus-server-as-a-proxy).

## Use oboku's server as a proxy

Some NAS refuse requests from the browser, and you cannot change their CORS answers. For such a NAS, check **Use oboku's server as a proxy** on the connector.

The app then sends each of its requests to your NAS through oboku's server: the sign-in, the lists of folders and the downloads of your books. oboku's server passes the answers of the NAS on to you as the NAS sends them. The app signs in and keeps its session as it does without the setting. If the NAS does not state the size of an answer, oboku's server stops the answer at 5 MiB.

Everything that oboku's server passes on counts towards your [monthly download quota](/guides/opds-servers#monthly-download-quota) and towards the quota of all users. **Profile > Quotas** shows how much of each is used this month.

Without the setting, your browser signs in to the NAS and downloads books from it, and they do not count towards the quota.

## Servers on your local network

oboku's server connects to your NAS for syncs and downloads, and for each request of the app when it is the connector's proxy. It only reaches servers on the public internet unless its instance allows private networks. A server on the machine oboku runs on counts as private too. On a self-hosted instance, an admin can allow your server, or private networks as a whole, from the [admin panel](/self-hosting/admin#private-networks) to use a server on your local network or on that machine.

## Self Signed certificate

If you use self signed certificate, configure your connector to allow self-signed certificate. Unless the connector uses oboku's server as a proxy, your browser connects to the NAS too, so open your NAS address at least once on your oboku client device to trust the certificate as well.
