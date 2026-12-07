"use client";
// Owner panel for the $QUOR contract address and the X link. Talks to admin-server/server.mjs
// through /api/admin/*. The password stays in this tab's memory only, never in storage.
import { useState, type FormEvent } from "react";
import { setSiteConfig, type SiteConfig } from "@/lib/siteConfig";
import { TICKER } from "@/lib/site";

type Saved = SiteConfig & { updatedAt: string | null };

async function call(path: string, body: Record<string, string>) {
  let res: Response;
  try {
    res = await fetch(`/api/admin/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("Server admin tidak bisa dihubungi.");
  }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? `Gagal (${res.status}).`);
  return j;
}

const field = "mt-1.5 block w-full rounded-xl border border-line-strong bg-surface-2 px-3.5 py-3 font-mono text-base text-ink outline-none focus:border-ink";
const label = "block text-sm text-muted";

export function AdminPanel() {
  const [password, setPassword] = useState("");
  const [cfg, setCfg] = useState<Saved | null>(null);
  const [ca, setCa] = useState("");
  const [x, setX] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pw1, setPw1] = useState("");
  const [pw2, setPw2] = useState("");

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const login = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const j = await call("login", { password });
      setCfg(j.config);
      setCa(j.config.ca);
      setX(j.config.x);
    });
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const j = await call("config", { password, ca, x });
      setCfg(j.config);
      setCa(j.config.ca);
      setX(j.config.x);
      setSiteConfig(j.config);
      setMsg({ ok: true, text: "Tersimpan. Situs memakai nilai baru sekarang juga." });
    });
  };

  const changePassword = (e: FormEvent) => {
    e.preventDefault();
    if (pw1.length < 10) return setMsg({ ok: false, text: "Password baru minimal 10 karakter." });
    if (pw1 !== pw2) return setMsg({ ok: false, text: "Kedua password baru tidak sama." });
    run(async () => {
      await call("password", { password, newPassword: pw1 });
      setPassword(pw1);
      setPw1("");
      setPw2("");
      setMsg({ ok: true, text: "Password diganti. Pakai password baru mulai sekarang." });
    });
  };

  const lock = () => {
    setPassword("");
    setCfg(null);
    setMsg(null);
  };

  const note = msg && (
    <p role="status" className={`mt-4 rounded-xl border p-3 text-sm ${msg.ok ? "border-ok/40 bg-ok/10 text-ok" : "border-danger/40 bg-danger/10 text-danger"}`}>
      {msg.text}
    </p>
  );

  if (!cfg)
    return (
      <form onSubmit={login} className="card max-w-md p-6">
        <label className={label} htmlFor="admin-pw">
          Password admin
        </label>
        <input id="admin-pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} autoFocus />
        <button type="submit" disabled={busy || !password} className="mpill mpill--light mt-5 disabled:opacity-50">
          {busy ? "Memeriksa…" : "Masuk"}
        </button>
        {note}
      </form>
    );

  return (
    <div className="grid max-w-2xl gap-6">
      <form onSubmit={save} className="card p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-xl font-medium">{TICKER}</h2>
          <span className="text-xs text-muted">{cfg.updatedAt ? `Terakhir diubah ${new Date(cfg.updatedAt).toLocaleString("id-ID")}` : "Belum pernah diubah"}</span>
        </div>

        <label className={`${label} mt-5`} htmlFor="admin-ca">
          Contract address (CA)
        </label>
        <input id="admin-ca" value={ca} onChange={(e) => setCa(e.target.value.trim())} placeholder="0x… (kosongkan untuk menampilkan “CA soon”)" spellCheck={false} className={field} />
        <p className="mt-1.5 text-xs text-muted">Alamat EVM 0x… (40 karakter hex) atau alamat base58. Tampil di beranda, footer dan halaman Tokenomics.</p>

        <label className={`${label} mt-5`} htmlFor="admin-x">
          Akun X
        </label>
        <input id="admin-x" value={x} onChange={(e) => setX(e.target.value.trim())} placeholder="@quorlockapp atau https://x.com/quorlockapp" spellCheck={false} className={field} />
        <p className="mt-1.5 text-xs text-muted">Dipakai oleh semua tombol dan link X di situs.</p>

        <div className="mt-6 flex flex-wrap gap-2">
          <button type="submit" disabled={busy} className="mpill mpill--light disabled:opacity-50">
            {busy ? "Menyimpan…" : "Simpan"}
          </button>
          <button type="button" onClick={() => { setCa(cfg.ca); setX(cfg.x); setMsg(null); }} className="mpill mpill--line">
            Batalkan perubahan
          </button>
          <button type="button" onClick={lock} className="mpill mpill--line">
            Kunci
          </button>
        </div>
        {note}
      </form>

      <form onSubmit={changePassword} className="card p-6">
        <h2 className="text-lg font-medium">Ganti password</h2>
        <label className={`${label} mt-4`} htmlFor="admin-pw1">
          Password baru (minimal 10 karakter)
        </label>
        <input id="admin-pw1" type="password" autoComplete="new-password" value={pw1} onChange={(e) => setPw1(e.target.value)} className={field} />
        <label className={`${label} mt-4`} htmlFor="admin-pw2">
          Ulangi password baru
        </label>
        <input id="admin-pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} className={field} />
        <button type="submit" disabled={busy || !pw1} className="mpill mpill--line mt-5 disabled:opacity-50">
          Ganti password
        </button>
      </form>
    </div>
  );
}
