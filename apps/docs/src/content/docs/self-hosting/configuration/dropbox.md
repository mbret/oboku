---
title: "Dropbox"
---

Configure these ENV.

- `DROPBOX_CLIENT_ID`: Create a new OAuth 2.0 Client IDs in the dropbox cloud console.

Configure the Dropbox app:

- Choose the **Full Dropbox** access type. A library sync lists the whole Dropbox of the user.
- Give it the `files.metadata.read`, `files.content.read` and `files.content.write` permissions.
- Add the redirect URI [https://app.oboku.me/auth-callback-dropbox](https://app.oboku.me/auth-callback-dropbox), with the origin of your own web url.
