import type { Metadata } from "next";
import { Container } from "@/components/ui";
import { AdminPanel } from "@/components/admin/AdminPanel";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

export default function Admin() {
  return (
    <Container className="py-14">
      <p className="meyebrow">Admin</p>
      <h1 className="mh mh--m">Site settings</h1>
      <p className="mt-6 mb-10 max-w-xl text-muted">Ubah contract address $QUOR dan akun X. Perubahan langsung tampil di seluruh situs, tanpa build ulang.</p>
      <AdminPanel />
    </Container>
  );
}
