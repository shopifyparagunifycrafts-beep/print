import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = { title: "Label Studio" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <nav>
          <strong>Label Studio</strong>
          <Link href="/">Purchase orders</Link>
          <Link href="/templates">Templates</Link>
          <Link href="/skus">SKU master</Link>
          <a href="/api/backup" className="right">Download backup</a>
        </nav>
        <main>{children}</main>
      </body>
    </html>
  );
}
