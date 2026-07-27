import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host =
    requestHeaders.get("x-forwarded-host") ??
    requestHeaders.get("host") ??
    "write-skew-lab.telemetry.sh";
  const protocol =
    requestHeaders.get("x-forwarded-proto") ??
    (host.startsWith("localhost") ? "http" : "https");

  return {
    metadataBase: new URL(`${protocol}://${host}`),
    title: "Write Skew Lab — Both transactions committed. The rule didn't.",
    description:
      "A deterministic simulator for write skew, snapshot isolation, serializable retries, roster locks, and invariant guard rows.",
    icons: {
      icon: "/favicon.svg",
      shortcut: "/favicon.svg",
    },
    openGraph: {
      title: "Both transactions committed. The rule didn't.",
      description:
        "See how successful transactions can jointly violate a cross-row invariant—and what telemetry must preserve.",
      type: "website",
      images: [
        {
          url: "/og.png",
          width: 1731,
          height: 909,
          alt: "Write Skew Lab: two successful transactions break one shared invariant",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: "Both transactions committed. The rule didn't.",
      description:
        "An interactive lab for write skew and transaction-invariant telemetry.",
      images: ["/og.png"],
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
