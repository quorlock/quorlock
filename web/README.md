# web: landing page, guide and playground (Phase 4)

Static Next.js 16 site (App Router, TypeScript, Tailwind 4, Motion). `next build` writes a fully static site to `out/`, which you can host on any static host.

```bash
npm install
npm run dev      # http://localhost:3000 (copies ../wallet/dist into public/app first)
npm run build    # -> out/
npm test         # headless Chrome smoke test of out/ (needs Chrome or Edge; CHROME_PATH to override)
SHOTS_DIR=./shots npm test   # also saves full-page screenshots
```

## Pages

| Route | Contents |
|---|---|
| `/` | 16 sections: hero with a real ML-DSA-65 signature made in the browser, stats, capabilities, how it works, access levels, use cases, live cost calculator (`eth_gasPrice` from the public RPC), limits and status, pricing (monthly/yearly), terminal agent (pq, Phase 5), download, FAQ, closing CTA |
| `/docs/` | Guide with sidebar and copyable code: wallet, CLI, terminal agent, x402, deploy, network, privacy, troubleshooting |
| `/try/` | Playground: keygen, sign, verify, tamper detection, all local |
| `/benchmark/` | Measured gas per action, a per-step profile, and live signing timings on the visitor's device |
| `/tokenomics/` | Clearly marked DRAFT, with no contract address |
| `/terms/`, `/privacy/`, `/refunds/` | Template legal text (have a lawyer review it) |
| `/app/index.html` | The Phase 3 wallet, copied from `../wallet/dist` at build time; also offered as a download |

## Customising

- **Brand, links, networks, numbers:** `src/lib/site.ts` (`BRAND` = "Quorlock", `SITE_URL` = https://quorlock.xyz, `LINKS.x` = @quorlockapp; `LINKS.github` still points to the bare domain until you set your repository). The token ticker placeholder is in `src/app/tokenomics/page.tsx`.
- **Colours:** the `@theme` block in `src/app/globals.css`.
- **Gas RPC for the calculator:** `NEXT_PUBLIC_GAS_RPC` (default: Robinhood Chain mainnet).

## Notes

- `cacheComponents` and `partialPrefetching` from the scaffold are turned off: they are not supported with `output: 'export'`.
- Scroll animations never hide server-rendered HTML: only elements below the fold after hydration fade in. They are off when `prefers-reduced-motion` is set. A test checks the page without JavaScript.
- Fonts are self-hosted by `next/font`, there is no analytics, and the only third-party request is the gas-price call.

## Deploy (live: https://quorlock.xyz)

The site runs on the VPS behind Cloudflare: nginx serves `/var/www/quorlock.xyz` (config `/etc/nginx/sites-available/quorlock.xyz`), HTTPS by Let's Encrypt/certbot with auto-renewal, `www` redirects to the apex.

To redeploy: `npm run deploy` (runs `scripts/deploy-vps.sh`: build, upload over SSH, swap, keep the previous copy as `.prev`). SSH asks for the password unless you have set up a key.

## Alternative: Cloudflare Pages

`wrangler.toml` defines the Pages project `quorlock` (output `out/`); `public/_headers` sets security and cache headers.

1. `npx wrangler login` (opens the browser, once per machine).
2. `npx wrangler pages project create quorlock --production-branch main` (once).
3. `npm run deploy:pages` builds and uploads; the site appears at `https://quorlock.pages.dev`.
4. Custom domain: Cloudflare dashboard → Workers & Pages → quorlock → Custom domains → add `quorlock.xyz` and `www.quorlock.xyz`. If the domain is not on Cloudflare yet, add it as a site first and change the nameservers at your registrar to the two Cloudflare gives you; HTTPS is issued automatically.
