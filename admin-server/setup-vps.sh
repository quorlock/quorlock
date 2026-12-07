#!/bin/sh
# Installs the Quorlock admin service on the VPS. Run as root after uploading server.mjs to /root/quorlock-admin.mjs.
# The admin password is read from stdin once and stored only as a scrypt hash:
#   printf '%s' 'the-password' | sh setup-vps.sh
set -e
APP=/opt/quorlock-admin
DATA=/var/lib/quorlock
SITE=/etc/nginx/sites-available/quorlock.xyz

id quorlock-admin >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin quorlock-admin
install -d -m 755 "$APP"
install -m 644 /root/quorlock-admin.mjs "$APP/server.mjs" && rm -f /root/quorlock-admin.mjs
install -d -m 755 -o quorlock-admin -g quorlock-admin "$DATA"

if [ ! -s "$DATA/admin.json" ]; then
  runuser -u quorlock-admin -- env DATA_DIR="$DATA" node "$APP/server.mjs" --set-password
else
  cat >/dev/null   # keep the existing password; ignore stdin
  echo "admin.json exists: password kept"
fi

cat > /etc/systemd/system/quorlock-admin.service <<'UNIT'
[Unit]
Description=Quorlock admin API ($QUOR contract address and X link)
After=network.target

[Service]
User=quorlock-admin
Group=quorlock-admin
Environment=DATA_DIR=/var/lib/quorlock
Environment=PORT=3410
ExecStart=/usr/bin/node /opt/quorlock-admin/server.mjs
Restart=on-failure
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=/var/lib/quorlock
UMask=0022

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now quorlock-admin
systemctl restart quorlock-admin

if ! grep -q "quorlock-admin" "$SITE"; then
  cp "$SITE" /root/quorlock.xyz.before-admin.bak
  awk '/# Next.js prefetch/ && !done {
    print "    # $QUOR settings, written by the quorlock-admin service";
    print "    location = /site-config.json {";
    print "        alias /var/lib/quorlock/site-config.json;";
    print "        default_type application/json;";
    print "        add_header Cache-Control \"no-store\" always;";
    print "        add_header X-Content-Type-Options \"nosniff\" always;";
    print "    }";
    print "    # quorlock-admin API: POST only, small bodies";
    print "    location /api/admin/ {";
    print "        limit_except POST { deny all; }";
    print "        client_max_body_size 4k;";
    print "        proxy_pass http://127.0.0.1:3410;";
    print "        proxy_set_header Host $host;";
    print "        proxy_set_header X-Real-IP $remote_addr;";
    print "        proxy_set_header CF-Connecting-IP $http_cf_connecting_ip;";
    print "        add_header Cache-Control \"no-store\" always;";
    print "    }";
    print "";
    done = 1 } { print }' "$SITE" > /tmp/quorlock-site.conf
  install -m 644 /tmp/quorlock-site.conf "$SITE" && rm -f /tmp/quorlock-site.conf
fi
nginx -t 2>&1 | tail -1
systemctl reload nginx
sleep 1
systemctl is-active quorlock-admin
