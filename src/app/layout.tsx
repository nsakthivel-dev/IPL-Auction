import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TATA IPL 2027 Official Auction Simulator",
  description:
    "Authentic IPL 2027 Player Auction Simulator powered by official iplt20.com retention, release, trade, and auction list data.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#060a14] text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
