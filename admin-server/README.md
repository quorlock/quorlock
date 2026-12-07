# quorlock-admin

Small API behind https://quorlock.xyz/admin/ that lets the owner change the `$QUOR` contract address and the X link without rebuilding the site.

- `POST /api/admin/login`, `/api/admin/config`, `/api/admin/password` (JSON, password in the body). nginx proxies these to `127.0.0.1:3410` and refuses other methods.
- The service writes `/var/lib/quorlock/site-config.json`; nginx serves it as `/site-config.json` and the site reads it in the browser (`web/src/lib/siteConfig.ts`).
- The password is stored only as a scrypt hash in `/var/lib/quorlock/admin.json` (mode 600). Five wrong passwords lock an address for 15 minutes; 30 from anywhere lock the API for an hour.
- Service: `systemctl status quorlock-admin`, logs: `journalctl -u quorlock-admin`.

Install or update on the VPS: upload `server.mjs` to `/root/quorlock-admin.mjs`, then `printf '%s' 'password' | sh setup-vps.sh` (an existing password is kept).
Reset a forgotten password on the VPS: `rm /var/lib/quorlock/admin.json` and run the setup again.
