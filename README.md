# Area Complaint app

Needs Node.js 18 or newer. No packages to install.

Mac or Linux:

    ADMIN_USER="admin" ADMIN_PASSWORD="choose-a-long-password" node server.js

Windows PowerShell:

    $env:ADMIN_USER="admin"; $env:ADMIN_PASSWORD="choose-a-long-password"; node server.js

Then open http://localhost:3000

- Complaints are saved in `data/complaints.json`. Back up this file.
- Only someone with the username and password can see complaints. Without both settings nobody can.
- Before putting it online, use HTTPS and a host with a disk that keeps files.
- Behind a proxy, all visitors share one address, so the 10-per-10-minutes limit applies to everyone together.

## Upload to GitHub

1. Unzip the download.
2. On github.com, choose New repository, then create it.
3. Select "uploading an existing file".
4. Drag in everything inside the `area-complaint-app` folder, including `public` and `data`, then commit.

Never upload `data/complaints.json` (it holds names and phone numbers) or your password.

GitHub Pages cannot run this app, because it needs a Node.js server.

Staff log in at http://localhost:3000/#staff (add `#staff` to your site address).
