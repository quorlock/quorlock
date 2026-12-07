#!/bin/sh
# pq installer for macOS and Linux.
#   curl -fsSL https://<your-site>/install.sh | sh
# Downloads the binary for this OS/CPU from your release host, checks its SHA-256,
# and puts it in ~/.local/bin (override with PQ_INSTALL_DIR).
#
# Environment:
#   PQ_REPO          GitHub "owner/repo" that publishes the release assets
#   PQ_RELEASE_BASE  full base URL of the assets instead (overrides PQ_REPO)
#   PQ_VERSION       release tag, e.g. v0.1.0 (default: latest)
#   PQ_BINARY        install this local file instead of downloading (e.g. dist/pq-linux-x64)
#   PQ_INSTALL_DIR   where to install (default: ~/.local/bin)
set -eu

REPO="${PQ_REPO:-quorlock/quorlock}"
VERSION="${PQ_VERSION:-latest}"
INSTALL_DIR="${PQ_INSTALL_DIR:-$HOME/.local/bin}"

say() { printf '%s\n' "pq-install: $*"; }
die() { printf '%s\n' "pq-install: error: $*" >&2; exit 1; }

case "$(uname -s)" in
  Linux) os=linux ;;
  Darwin) os=macos ;;
  *) die "unsupported OS $(uname -s); on Windows use install.ps1" ;;
esac
case "$(uname -m)" in
  x86_64|amd64) arch=x64 ;;
  arm64|aarch64) arch=arm64 ;;
  *) die "unsupported CPU $(uname -m)" ;;
esac
asset="pq-$os-$arch"

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
  elif command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | cut -d' ' -f1
  else die "need sha256sum or shasum to verify the download"; fi
}

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT INT TERM

if [ -n "${PQ_BINARY:-}" ]; then
  [ -f "$PQ_BINARY" ] || die "PQ_BINARY not found: $PQ_BINARY"
  cp "$PQ_BINARY" "$tmp/pq"
  say "installing local file $PQ_BINARY (no checksum to compare against)"
else
  if [ -n "${PQ_RELEASE_BASE:-}" ]; then
    base="${PQ_RELEASE_BASE%/}"
  else
    case "$REPO" in OWNER/*) die "no release host configured: set PQ_REPO=owner/repo or PQ_RELEASE_BASE=<url>, or build from source (see agent/README.md)" ;; esac
    if [ "$VERSION" = latest ]; then base="https://github.com/$REPO/releases/latest/download"
    else base="https://github.com/$REPO/releases/download/$VERSION"; fi
  fi
  command -v curl >/dev/null 2>&1 || die "curl is required"
  say "downloading $asset from $base"
  curl -fsSL "$base/$asset" -o "$tmp/pq" || die "download failed: $base/$asset"
  curl -fsSL "$base/$asset.sha256" -o "$tmp/pq.sha256" || die "checksum download failed: $base/$asset.sha256"
  expected="$(cut -d' ' -f1 < "$tmp/pq.sha256")"
  actual="$(sha256 "$tmp/pq")"
  [ "$expected" = "$actual" ] || die "checksum mismatch (expected $expected, got $actual); not installing"
  say "checksum ok ($actual)"
fi

chmod +x "$tmp/pq"
mkdir -p "$INSTALL_DIR"
mv "$tmp/pq" "$INSTALL_DIR/pq"
say "installed $INSTALL_DIR/pq"

case ":$PATH:" in
  *":$INSTALL_DIR:"*) ;;
  *) say "add it to your PATH, e.g.:  echo 'export PATH=\"$INSTALL_DIR:\$PATH\"' >> ~/.profile" ;;
esac
"$INSTALL_DIR/pq" --version || true
say "set an API key (e.g. export ANTHROPIC_API_KEY=...) or run Ollama locally, then run: pq"
